import { and, asc, eq, gt, isNull } from "drizzle-orm";

import { db } from "@/db";
import { paymentOrder, subscription } from "@/db/schema";
import { queryRefund, refundTrade } from "@/lib/alipay";
import { PaymentConflictError } from "@/lib/payment-service";
import { buildRefundRequestNo, planStackedShift, quoteRefund } from "@/lib/refund-policy";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RefundOutcome =
  | { status: "not_found" }
  | { status: "not_paid" }
  | { status: "already_refunded"; refundCents: number }
  | { status: "not_eligible"; reason: string }
  | { status: "gateway_failed"; detail: string }
  | { status: "db_conflict"; detail: string }
  | { status: "refunded"; refundCents: number; outRequestNo: string };

type PaymentOrderRow = typeof paymentOrder.$inferSelect;
type RefundQuote = ReturnType<typeof quoteRefund>;
type RefundGateway = typeof refundTrade;
type RefundQueryGateway = typeof queryRefund;

/**
 * 恢复在途退款时使用预占那一刻的报价。
 *
 * 不能用「恢复时刻」重算：首次发起可能在 7 天窗口内，网关超时后隔几天
 * 才恢复，重算会变成不可退、未使用天数 0，导致后续订阅不前移。
 */
function quoteFromSnapshot(order: PaymentOrderRow, fallback: RefundQuote): RefundQuote {
  if (order.refundRemainingDays === null || order.refundUsedDays === null) return fallback;
  return {
    eligible: true,
    refundCents: order.refundCents ?? fallback.refundCents,
    usedDays: order.refundUsedDays,
    remainingDays: order.refundRemainingDays,
  };
}

/**
 * 把「支付宝已确认退款」落成本地状态：订单 + 订阅回滚。
 *
 * 正常路径与「查询确认已退」的恢复路径共用这一份，避免两条路径的订阅
 * 回滚逻辑漂移。refundCents 可由查询结果覆盖：恢复时不能重新按今天的
 * 天数再算一遍，必须用支付宝实际退的金额。
 */
async function settleRefund(input: {
  order: PaymentOrderRow;
  quote: RefundQuote;
  outRequestNo: string;
  now: Date;
  refundCents?: number;
}): Promise<RefundOutcome> {
  const { order, quote, outRequestNo, now } = input;
  const refundCents = input.refundCents ?? quote.refundCents;

  try {
    await db.transaction(async (tx) => {
      // 状态守卫：只有仍是「已支付」且预占号匹配的订单才落退款状态。
      const updated = await tx
        .update(paymentOrder)
        .set({
          status: "refunded",
          refundCents,
          refundOutRequestNo: outRequestNo,
          refundedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(paymentOrder.id, order.id),
            eq(paymentOrder.status, "paid"),
            eq(paymentOrder.refundOutRequestNo, outRequestNo)
          )
        )
        .returning({ id: paymentOrder.id });

      if (updated.length === 0) {
        throw new PaymentConflictError("订单状态已变化，退款落库被拒绝");
      }

      // 用户已删号时没有订阅可回收，订单状态照样落库（用于对账）
      if (!order.userId) return;

      const [refundedRow] = await tx
        .select()
        .from(subscription)
        .where(eq(subscription.id, `alipay_${order.id}`))
        .limit(1);

      if (!refundedRow) return;

      const laterRows = await tx
        .select()
        .from(subscription)
        .where(
          and(
            eq(subscription.userId, order.userId),
            eq(subscription.status, "active"),
            gt(subscription.currentPeriodEnd, now)
          )
        )
        .orderBy(asc(subscription.createdAt));

      const shift = planStackedShift({
        refunded: {
          id: refundedRow.id,
          currentPeriodStart: refundedRow.currentPeriodStart,
          currentPeriodEnd: refundedRow.currentPeriodEnd,
        },
        laterRows: laterRows
          .filter((row) => row.id !== refundedRow.id)
          .filter(
            (row) =>
              row.createdAt.getTime() > refundedRow.createdAt.getTime() ||
              (row.createdAt.getTime() === refundedRow.createdAt.getTime() &&
                row.id > refundedRow.id)
          )
          .map((row) => ({
            id: row.id,
            currentPeriodStart: row.currentPeriodStart,
            currentPeriodEnd: row.currentPeriodEnd,
          })),
        // 被退订单未使用的天数：这些天数原本被后续行继承了，必须一起收回
        unusedDays: quote.remainingDays,
      });

      for (const row of shift) {
        await tx
          .update(subscription)
          .set({
            currentPeriodStart: row.currentPeriodStart,
            currentPeriodEnd: row.currentPeriodEnd,
            endsAt: row.currentPeriodEnd,
            modifiedAt: now,
          })
          .where(eq(subscription.id, row.id));
      }

      // 不删行——保留历史，判定层本来就只看 currentPeriodEnd > now。
      await tx
        .update(subscription)
        .set({
          status: "refunded",
          currentPeriodEnd: now,
          endsAt: now,
          endedAt: now,
          modifiedAt: now,
        })
        .where(and(eq(subscription.id, `alipay_${order.id}`), isNull(subscription.endedAt)));
    });
  } catch (error) {
    if (error instanceof PaymentConflictError) {
      // 钱已经退了、本地状态没跟上：必须让人工对账，不能静默继续。
      return { status: "db_conflict", detail: error.message };
    }
    throw error;
  }

  return { status: "refunded", refundCents, outRequestNo };
}

/**
 * 退款结果不确定时查支付宝。
 *
 * 返回 null 表示「支付宝确认没有这笔退款」，调用方可以释放预占后重试；
 * 返回 outcome 表示「已经退了（并落库）」或「查询失败，必须人工对账」。
 */
async function recoverRefund(input: {
  order: PaymentOrderRow;
  quote: RefundQuote;
  outRequestNo: string;
  now: Date;
  queryGateway: RefundQueryGateway;
}): Promise<RefundOutcome | null> {
  let result: Awaited<ReturnType<RefundQueryGateway>>;
  try {
    result = await input.queryGateway({
      outTradeNo: input.order.id,
      outRequestNo: input.outRequestNo,
    });
  } catch {
    return {
      status: "db_conflict",
      detail: "退款结果不确定：查询支付宝失败，请先人工对账，不要再次发起退款",
    };
  }

  if (!result.success) {
    return {
      status: "db_conflict",
      detail: "退款结果不确定：支付宝查询未成功，请先人工对账，不要再次发起退款",
    };
  }

  if (!result.refunded) return null;

  return settleRefund({
    order: input.order,
    quote: input.quote,
    outRequestNo: input.outRequestNo,
    now: input.now,
    refundCents: result.refundCents,
  });
}

/**
 * 对一笔已支付订单发起退款。
 *
 * 顺序是「预占 → 问支付宝 → 落库」：
 * - 预占是一次带条件的原子 UPDATE（status=paid 且 refundOutRequestNo 为空），
 *   并发/重跑只有一个能拿到退款权；
 * - outRequestNo 由订单号确定性生成，网关重试用同一个号，支付宝按幂等处理；
 * - 网关失败/超时先查 `alipay.trade.fastpay.refund.query`：
 *   确认已退就补落库，确认没退才释放预占；
 * - 查询也失败时保留预占并返回 db_conflict，要求人工对账，
 *   绝不在结果不确定时再发一笔新退款。
 */
export async function refundPaidOrder(input: {
  outTradeNo: string;
  now?: Date;
  /** 测试注入；生产不传，走 lib/alipay。 */
  refundGateway?: RefundGateway;
  queryGateway?: RefundQueryGateway;
}): Promise<RefundOutcome> {
  const now = input.now ?? new Date();
  const queryGateway = input.queryGateway ?? queryRefund;

  const [order] = await db
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, input.outTradeNo))
    .limit(1);

  if (!order) return { status: "not_found" };
  if (order.status === "refunded") {
    return { status: "already_refunded", refundCents: order.refundCents ?? 0 };
  }
  if (order.status !== "paid" || !order.paidAt) return { status: "not_paid" };

  const quote = quoteRefund({
    paidCents: order.amountCents,
    totalDays: order.days,
    paidAt: order.paidAt,
    now,
  });

  // 上一次退款预占后没有释放：先查支付宝真实结果。
  // - 已退：补落库（用预占时的报价快照）；
  // - 未退：释放陈旧预占，继续正常流程；
  // - 查询失败：保留预占，人工对账。
  if (order.refundOutRequestNo) {
    const recovered = await recoverRefund({
      order,
      quote: quoteFromSnapshot(order, quote),
      outRequestNo: order.refundOutRequestNo,
      now,
      queryGateway,
    });
    if (recovered) return recovered;

    await db
      .update(paymentOrder)
      .set({
        refundOutRequestNo: null,
        refundCents: null,
        refundRemainingDays: null,
        refundUsedDays: null,
        refundQuotedAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentOrder.id, order.id),
          eq(paymentOrder.status, "paid"),
          eq(paymentOrder.refundOutRequestNo, order.refundOutRequestNo)
        )
      );
  }

  if (!quote.eligible) {
    return { status: "not_eligible", reason: quote.reason ?? "不可退款" };
  }

  const outRequestNo = buildRefundRequestNo(order.id);

  // 原子预占：并发调用只有一个能成功。预占失败时重新读一次，
  // 区分「已经退完」与「另一笔在途/结果不确定」。
  const [claimed] = await db
    .update(paymentOrder)
    .set({
      refundOutRequestNo: outRequestNo,
      // 报价快照与预占同一行落库：恢复时不再按当天重算
      refundCents: quote.refundCents,
      refundRemainingDays: quote.remainingDays,
      refundUsedDays: quote.usedDays,
      refundQuotedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(paymentOrder.id, order.id),
        eq(paymentOrder.status, "paid"),
        isNull(paymentOrder.refundOutRequestNo)
      )
    )
    .returning({ id: paymentOrder.id });

  if (!claimed) {
    const [fresh] = await db
      .select()
      .from(paymentOrder)
      .where(eq(paymentOrder.id, order.id))
      .limit(1);
    if (fresh?.status === "refunded") {
      return { status: "already_refunded", refundCents: fresh.refundCents ?? 0 };
    }
    return {
      status: "db_conflict",
      detail: "另一笔退款已预占该订单，或订单状态已变化；请稍后重试或人工对账",
    };
  }

  const releaseClaim = async () => {
    await db
      .update(paymentOrder)
      .set({
        refundOutRequestNo: null,
        refundCents: null,
        refundRemainingDays: null,
        refundUsedDays: null,
        refundQuotedAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentOrder.id, order.id),
          eq(paymentOrder.status, "paid"),
          eq(paymentOrder.refundOutRequestNo, outRequestNo)
        )
      );
  };

  const gatewayFn = input.refundGateway ?? refundTrade;
  let gateway: Awaited<ReturnType<RefundGateway>>;
  try {
    gateway = await gatewayFn({
      outTradeNo: order.id,
      refundCents: quote.refundCents,
      outRequestNo,
      reason: `Ztheme 退款：已用 ${quote.usedDays} 天，剩余 ${quote.remainingDays} 天按比例退还`,
    });
  } catch (error) {
    const recovered = await recoverRefund({
      order,
      quote,
      outRequestNo,
      now,
      queryGateway,
    });
    if (recovered) return recovered;
    await releaseClaim();
    throw error;
  }

  if (!gateway.success) {
    // 失败响应也可能是「上一次其实已成功」；先查，再决定释放。
    const recovered = await recoverRefund({
      order,
      quote,
      outRequestNo,
      now,
      queryGateway,
    });
    if (recovered) return recovered;
    await releaseClaim();
    return {
      status: "gateway_failed",
      detail: JSON.stringify(gateway.raw).slice(0, 500),
    };
  }

  return settleRefund({ order, quote, outRequestNo, now });
}

/** 只算不退：给客服核对用。 */
export async function previewRefund(input: { outTradeNo: string; now?: Date }) {
  const [order] = await db
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, input.outTradeNo))
    .limit(1);

  if (!order || order.status !== "paid" || !order.paidAt) return null;

  return quoteRefund({
    paidCents: order.amountCents,
    totalDays: order.days,
    paidAt: order.paidAt,
    now: input.now,
  });
}

/** 订单已用天数（展示用）。 */
export function usedDaysOf(paidAt: Date, now: Date = new Date()): number {
  return Math.max(1, Math.floor((now.getTime() - paidAt.getTime()) / DAY_MS) + 1);
}
