import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";

import { paymentOrder, subscription, user } from "../db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

async function setup() {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const now = new Date();
  await database.insert(paymentOrder).values({
    id: "order-1",
    userId: null,
    provider: "alipay",
    plan: "pro",
    days: 30,
    amountCents: 3000,
    status: "paid",
    paidAt: new Date(now.getTime() - DAY_MS),
    expiresAt: new Date(now.getTime() + 30 * DAY_MS),
    createdAt: new Date(now.getTime() - DAY_MS),
    updatedAt: new Date(now.getTime() - DAY_MS),
  });

  return { client, database };
}

test("退款：同一订单重试复用同一个 out_request_no，不重复调用网关", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const { refundPaidOrder } = await import("../lib/refund-service");
  const calls: string[] = [];
  const gateway = async (input: { outRequestNo: string }) => {
    calls.push(input.outRequestNo);
    return { success: true, raw: { code: "10000" } };
  };

  const first = await refundPaidOrder({ outTradeNo: "order-1", refundGateway: gateway });
  assert.equal(first.status, "refunded");
  assert.equal(first.status === "refunded" ? first.outRequestNo : "", "rf_order-1");

  const second = await refundPaidOrder({ outTradeNo: "order-1", refundGateway: gateway });
  assert.equal(second.status, "already_refunded");
  assert.deepEqual(calls, ["rf_order-1"], "第二次不得再调用支付宝");

  const [row] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.equal(row!.status, "refunded");
  assert.equal(row!.refundOutRequestNo, "rf_order-1");
  assert.equal(row!.refundCents, 3000);
});

test("退款：网关失败释放预占，订单回到可重试状态", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const { refundPaidOrder } = await import("../lib/refund-service");
  const failed = await refundPaidOrder({
    outTradeNo: "order-1",
    refundGateway: async () => ({ success: false, raw: { code: "40004" } }),
    queryGateway: async () => ({ success: true, refunded: false, raw: {} }),
  });
  assert.equal(failed.status, "gateway_failed");

  const [afterFailure] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.equal(afterFailure!.status, "paid");
  assert.equal(afterFailure!.refundOutRequestNo, null);

  const retried = await refundPaidOrder({
    outTradeNo: "order-1",
    refundGateway: async () => ({ success: true, raw: { code: "10000" } }),
  });
  assert.equal(retried.status, "refunded");
});

test("退款：并发调用只有一个拿到退款权", async (t) => {
  const { client } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const { refundPaidOrder } = await import("../lib/refund-service");
  let calls = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gateway = async () => {
    calls += 1;
    await gate;
    return { success: true, raw: { code: "10000" } };
  };

  const first = refundPaidOrder({ outTradeNo: "order-1", refundGateway: gateway });
  const second = refundPaidOrder({ outTradeNo: "order-1", refundGateway: gateway });
  await new Promise((resolve) => setTimeout(resolve, 50));
  release?.();

  const results = await Promise.all([first, second]);
  const refunded = results.filter((result) => result.status === "refunded");
  assert.equal(refunded.length, 1, JSON.stringify(results));
  assert.equal(calls, 1, "只有拿到预占的调用可以访问网关");
});

test("退款：查询确认已退时补落库，不重发退款", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });
  await database
    .update(paymentOrder)
    .set({ refundOutRequestNo: "rf_order-1" })
    .where(eq(paymentOrder.id, "order-1"));

  const { refundPaidOrder } = await import("../lib/refund-service");
  let refundCalls = 0;
  const result = await refundPaidOrder({
    outTradeNo: "order-1",
    refundGateway: async () => {
      refundCalls += 1;
      throw new Error("查询已确认退款，不应再调用退款接口");
    },
    queryGateway: async () => ({
      success: true,
      refunded: true,
      refundCents: 3000,
      raw: { code: "10000" },
    }),
  });

  assert.equal(result.status, "refunded");
  assert.equal(refundCalls, 0);
  const [row] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.equal(row!.status, "refunded");
  assert.equal(row!.refundCents, 3000);
  assert.equal(row!.refundOutRequestNo, "rf_order-1");
});

test("退款：查询确认未退时释放陈旧预占并正常重试", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });
  await database
    .update(paymentOrder)
    .set({ refundOutRequestNo: "rf_order-1" })
    .where(eq(paymentOrder.id, "order-1"));

  const { refundPaidOrder } = await import("../lib/refund-service");
  let queries = 0;
  let refunds = 0;
  const result = await refundPaidOrder({
    outTradeNo: "order-1",
    queryGateway: async () => {
      queries += 1;
      return { success: true, refunded: false, raw: {} };
    },
    refundGateway: async () => {
      refunds += 1;
      return { success: true, raw: { code: "10000" } };
    },
  });

  assert.equal(result.status, "refunded");
  assert.equal(queries, 1);
  assert.equal(refunds, 1);
});

test("退款：查询失败时保留预占，要求人工对账", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });
  await database
    .update(paymentOrder)
    .set({ refundOutRequestNo: "rf_order-1" })
    .where(eq(paymentOrder.id, "order-1"));

  const { refundPaidOrder } = await import("../lib/refund-service");
  let refunds = 0;
  const result = await refundPaidOrder({
    outTradeNo: "order-1",
    queryGateway: async () => {
      throw new Error("network down");
    },
    refundGateway: async () => {
      refunds += 1;
      return { success: true, raw: {} };
    },
  });

  assert.equal(result.status, "db_conflict");
  assert.equal(refunds, 0, "结果不确定时绝不能重发退款");
  const [row] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.ok(row);
  assert.equal(row.refundOutRequestNo, "rf_order-1");
  assert.equal(row.status, "paid");
});

test("退款恢复使用预占时报价：超过 7 天仍按未使用天数前移后续订阅", async (t) => {
  const { client, database } = await setup();
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const [order] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.ok(order);
  assert.ok(order.paidAt);
  const start = order.paidAt;
  const end1 = new Date(start.getTime() + 30 * DAY_MS);

  await database.insert(user).values({
    id: "refund-user",
    name: "退款用户",
    email: "refund@example.com",
    emailVerified: false,
    createdAt: start,
    updatedAt: start,
  });
  await database
    .update(paymentOrder)
    .set({ userId: "refund-user" })
    .where(eq(paymentOrder.id, "order-1"));

  await database.insert(subscription).values([
    {
      id: "alipay_order-1",
      createdAt: start,
      startedAt: start,
      status: "active",
      currentPeriodStart: start,
      currentPeriodEnd: end1,
      userId: "refund-user",
      source: "alipay",
    },
    {
      id: "alipay_order-2",
      createdAt: new Date(start.getTime() + 1000),
      startedAt: end1,
      status: "active",
      currentPeriodStart: end1,
      currentPeriodEnd: new Date(end1.getTime() + 30 * DAY_MS),
      userId: "refund-user",
      source: "alipay",
    },
  ]);

  const { refundPaidOrder } = await import("../lib/refund-service");

  // 第一次：网关超时、查询也失败 → 预占保留，报价快照落库
  const first = await refundPaidOrder({
    outTradeNo: "order-1",
    refundGateway: async () => {
      throw new Error("gateway timeout");
    },
    queryGateway: async () => {
      throw new Error("query timeout");
    },
  });
  assert.equal(first.status, "db_conflict");

  const [claimed] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, "order-1"));
  assert.equal(claimed!.refundOutRequestNo, "rf_order-1");
  assert.equal(claimed!.refundRemainingDays, 28, "报价快照必须与预占一起落库");

  // 第 9 天恢复：按当天重算会判不可退（窗口 7 天），必须使用快照
  const recoveryNow = new Date(start.getTime() + 9 * DAY_MS);
  const second = await refundPaidOrder({
    outTradeNo: "order-1",
    now: recoveryNow,
    queryGateway: async () => ({
      success: true,
      refunded: true,
      refundCents: 2800,
      raw: {},
    }),
  });
  assert.equal(second.status, "refunded");
  assert.equal(second.status === "refunded" ? second.refundCents : 0, 2800);

  const [later] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.id, "alipay_order-2"));
  assert.equal(
    later!.currentPeriodEnd.getTime(),
    end1.getTime() + 2 * DAY_MS,
    "后续订阅应被前移 28 天（剩余天数），而不是不动"
  );
});
