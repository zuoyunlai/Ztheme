import { and, asc, eq, gt, isNull } from "drizzle-orm";

import { db } from "@/db";
import { paymentOrder, subscription } from "@/db/schema";
import { refundTrade } from "@/lib/alipay";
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

/**
 * 对一笔已支付订单发起退款。
 *
 * 为什么不做「用户自助一键退款」：现在是个体收款 + 支付宝收银台，
 * 没有客服工单系统，也没有风控。自动退款一旦逻辑有洞，被刷一次就是真金白银。
 * 所以做成**需要显式调用**的服务函数，由维护者在确认后触发
 * （见 scripts/refund-order.ts），并保留完整审计字段。
 *
 * 顺序刻意是「先问支付宝、再落库」：
 * 若先落库再调接口，接口失败会留下「本地已退、实际没退」的脏状态，
 * 用户拿不到钱却看到已退款。反过来最坏只是「支付宝退了、本地没记」，
 * 可以靠对账补上，且重复退款会被支付宝按 out_request_no 拒绝。
 */
export async function refundPaidOrder(input: {
  outTradeNo: string;
  now?: Date;
}): Promise<RefundOutcome> {
  const now = input.now ?? new Date();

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

  if (!quote.eligible) {
    return { status: "not_eligible", reason: quote.reason ?? "不可退款" };
  }

  const outRequestNo = buildRefundRequestNo(order.id, now);
  const gateway = await refundTrade({
    outTradeNo: order.id,
    refundCents: quote.refundCents,
    outRequestNo,
    reason: `Ztheme 退款：已用 ${quote.usedDays} 天，剩余 ${quote.remainingDays} 天按比例退还`,
  });

  if (!gateway.success) {
    return {
      status: "gateway_failed",
      detail: JSON.stringify(gateway.raw).slice(0, 500),
    };
  }

  // 支付宝已退成功，再落库。
  try {
    await db.transaction(async (tx) => {
      // 状态守卫：只有仍是「已支付」的订单才落退款状态。
      // 没有这个条件，并发/重跑时后一次落库会覆盖前一次的退款金额与请求号。
      const updated = await tx
        .update(paymentOrder)
        .set({
          status: "refunded",
          refundCents: quote.refundCents,
          refundOutRequestNo: outRequestNo,
          refundedAt: now,
          updatedAt: now,
        })
        .where(and(eq(paymentOrder.id, order.id), eq(paymentOrder.status, "paid")))
        .returning({ id: paymentOrder.id });

      if (updated.length === 0) {
        throw new PaymentConflictError("订单状态已变化，退款落库被拒绝");
      }

      // 用户已删号时没有订阅可回收，订单状态照样落库（用于对账）
      if (!order.userId) return;

      // 权益回收：把这条订单开出来的那段订阅截到现在，
      // 并把后续顺延的行整体前移同样天数（否则用户白拿被退订单没用的那些天）。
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

  return { status: "refunded", refundCents: quote.refundCents, outRequestNo };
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
