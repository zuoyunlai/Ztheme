import { randomBytes } from "node:crypto";

import { and, eq, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import type { DbExecutor } from "@/db";
import {
  PAYMENT_ORDER_TTL_MINUTES,
  PRO_PACK_DAYS,
  PRO_PACK_PRICE_CENTS,
} from "@/lib/constants";
import { getActiveSubscription } from "@/lib/entitlements";
import { paymentOrder, subscription } from "@/db/schema";

/**
 * 时长包订单与开通。
 *
 * 订单状态：created → paid / closed / failed。
 * 金额与天数只从这里写，调用方不能传价格。
 */

export class PaymentAmountMismatchError extends Error {
  constructor() {
    super("支付金额与订单不一致");
    this.name = "PaymentAmountMismatchError";
  }
}

export class PaymentConflictError extends Error {
  constructor(message = "订单状态冲突") {
    super(message);
    this.name = "PaymentConflictError";
  }
}

export type GrantResult = "granted" | "already" | "not_found";

const DAY_MS = 24 * 60 * 60 * 1000;

function newOutTradeNo(now: Date): string {
  // 支付宝 out_trade_no 最长 64；时间戳 + 8 位随机足够避免碰撞
  return `ZT${now.getTime().toString(36)}${randomBytes(4).toString("hex")}`;
}

export async function createProOrder(userId: string) {
  const now = new Date();
  const [order] = await db
    .insert(paymentOrder)
    .values({
      id: newOutTradeNo(now),
      userId,
      provider: "alipay",
      plan: "pro",
      days: PRO_PACK_DAYS,
      amountCents: PRO_PACK_PRICE_CENTS,
      status: "created",
      expiresAt: new Date(now.getTime() + PAYMENT_ORDER_TTL_MINUTES * 60 * 1000),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return order;
}

export async function getOrderByOutTradeNo(
  outTradeNo: string,
  executor: DbExecutor = db
) {
  const [order] = await executor
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, outTradeNo))
    .limit(1);
  return order ?? null;
}

/**
 * 验签通过后调用：把订单置 paid 并开通/顺延 30 天。
 *
 * - 同一订单重复通知、tradeNo 相同：幂等返回 already，不重复写订阅
 * - 金额不一致：抛错，调用方不得开通
 * - 用户已有有效 Pro：新周期从现有到期时间往后顺延，不吞掉剩余天数
 */
export async function grantSubscriptionForPaidOrder(input: {
  outTradeNo: string;
  tradeNo: string;
  amountCents: number;
  rawNotify?: string;
}): Promise<GrantResult> {
  return db.transaction(async (tx) => {
    // 同一订单的并发通知在这里排队
    await tx.execute(sql`select id from payment_order where id = ${input.outTradeNo} for update`);

    const [order] = await tx
      .select()
      .from(paymentOrder)
      .where(eq(paymentOrder.id, input.outTradeNo))
      .limit(1);

    if (!order) return "not_found";
    if (order.amountCents !== input.amountCents) throw new PaymentAmountMismatchError();

    if (order.status === "paid") {
      if (order.tradeNo === input.tradeNo) return "already";
      throw new PaymentConflictError("该订单已由另一笔支付宝交易支付");
    }

    const now = new Date();
    // 读权益走单一真源，不在这里自己拼 subscription 查询
    const active = await getActiveSubscription(order.userId, tx);
    const periodStart =
      active && active.currentPeriodEnd > now ? active.currentPeriodEnd : now;
    const periodEnd = new Date(periodStart.getTime() + order.days * DAY_MS);

    await tx
      .update(paymentOrder)
      .set({
        status: "paid",
        tradeNo: input.tradeNo,
        paidAt: now,
        rawNotify: input.rawNotify ?? null,
        updatedAt: now,
      })
      .where(eq(paymentOrder.id, order.id));

    await tx.insert(subscription).values({
      // 订单号天然唯一：重复开通会撞主键，作为最后一道幂等保险
      id: `alipay_${order.id}`,
      createdAt: now,
      modifiedAt: now,
      amount: order.amountCents,
      currency: "CNY",
      recurringInterval: null,
      status: "active",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      startedAt: now,
      endsAt: periodEnd,
      source: "alipay",
      plan: order.plan,
      note: `alipay:${input.tradeNo}`,
      userId: order.userId,
    });

    return "granted";
  });
}

/** 未支付订单关单；已支付的订单不动。 */
export async function closeOrder(outTradeNo: string): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .update(paymentOrder)
    .set({ status: "closed", updatedAt: now })
    .where(and(eq(paymentOrder.id, outTradeNo), eq(paymentOrder.status, "created")))
    .returning({ id: paymentOrder.id });
  return rows.length > 0;
}

/** 对账用：取已过期待查的订单。 */
export async function listExpiredCreatedOrders(now: Date, limit = 50) {
  return db
    .select()
    .from(paymentOrder)
    .where(and(eq(paymentOrder.status, "created"), lt(paymentOrder.expiresAt, now)))
    .limit(limit);
}
