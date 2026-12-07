import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { desc, eq } from "drizzle-orm";

import { user, subscription } from "../db/schema";
import { PRO_PACK_DAYS, PRO_PACK_PRICE_CENTS } from "../lib/constants";

const DAY_MS = 24 * 60 * 60 * 1000;

// 一个测试内跑完：db 代理会缓存第一次连上的库
test("支付宝时长包：开通、幂等与续期", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "payer",
    name: "付款用户",
    email: "payer@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { PaymentAmountMismatchError, createProOrder, grantSubscriptionForPaidOrder } =
    await import("../lib/payment-service");

  const first = await createProOrder("payer");
  assert.equal(first.amountCents, PRO_PACK_PRICE_CENTS);
  assert.equal(first.days, PRO_PACK_DAYS);
  assert.equal(first.status, "created");

  const granted = await grantSubscriptionForPaidOrder({
    outTradeNo: first.id,
    tradeNo: "trade-1",
    amountCents: PRO_PACK_PRICE_CENTS,
    rawNotify: "{}",
  });
  assert.equal(granted, "granted");

  const afterGrant = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, "payer"))
    .orderBy(desc(subscription.createdAt));
  assert.equal(afterGrant.length, 1);
  const firstSub = afterGrant[0];
  assert.ok(firstSub);
  assert.equal(firstSub.source, "alipay");
  assert.equal(firstSub.status, "active");
  const firstEnd = firstSub.currentPeriodEnd.getTime();
  assert.ok(firstEnd > Date.now() + (PRO_PACK_DAYS - 1) * DAY_MS);

  // 同一笔交易重复通知：不重复开通
  const replay = await grantSubscriptionForPaidOrder({
    outTradeNo: first.id,
    tradeNo: "trade-1",
    amountCents: PRO_PACK_PRICE_CENTS,
  });
  assert.equal(replay, "already");
  const afterReplay = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, "payer"));
  assert.equal(afterReplay.length, 1);

  // 金额不符：拒绝开通
  const second = await createProOrder("payer");
  await assert.rejects(
    () =>
      grantSubscriptionForPaidOrder({
        outTradeNo: second.id,
        tradeNo: "trade-2",
        amountCents: 1,
      }),
    (error: unknown) => error instanceof PaymentAmountMismatchError
  );

  // 已有有效订阅时续期：从原到期时间往后顺延，不吞掉剩余天数
  const extended = await grantSubscriptionForPaidOrder({
    outTradeNo: second.id,
    tradeNo: "trade-2",
    amountCents: PRO_PACK_PRICE_CENTS,
  });
  assert.equal(extended, "granted");

  const afterExtend = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, "payer"))
    .orderBy(desc(subscription.createdAt));
  assert.equal(afterExtend.length, 2);
  assert.equal(
    afterExtend[0]!.currentPeriodEnd.getTime(),
    firstEnd + PRO_PACK_DAYS * DAY_MS,
    "续期应从原到期时间往后顺延"
  );
});

test("已退款订单收到迟到的成功通知：不重新发放权益，也不报冲突", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "refunded-payer",
    name: "退款用户",
    email: "refunded@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { createProOrder, grantSubscriptionForPaidOrder } = await import(
    "../lib/payment-service"
  );
  const { paymentOrder } = await import("../db/schema");

  const order = await createProOrder("refunded-payer");
  assert.equal(
    await grantSubscriptionForPaidOrder({
      outTradeNo: order.id,
      tradeNo: "trade-refund",
      amountCents: PRO_PACK_PRICE_CENTS,
    }),
    "granted"
  );

  // 模拟退款完成：订单与订阅都已是 refunded
  await database
    .update(paymentOrder)
    .set({ status: "refunded", refundCents: PRO_PACK_PRICE_CENTS })
    .where(eq(paymentOrder.id, order.id));
  await database
    .update(subscription)
    .set({ status: "refunded", endedAt: now })
    .where(eq(subscription.id, `alipay_${order.id}`));

  // 迟到的成功通知：必须返回 already（而不是抛主键冲突让支付宝无限重试）
  const late = await grantSubscriptionForPaidOrder({
    outTradeNo: order.id,
    tradeNo: "trade-refund",
    amountCents: PRO_PACK_PRICE_CENTS,
  });
  assert.equal(late, "already");

  const rows = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, "refunded-payer"));
  assert.equal(rows.length, 1, "不能因为重复通知多出一条订阅");
  assert.equal(rows[0]!.status, "refunded");
});

test("同一用户两笔不同订单并发回调：权益必须各延长一档，不能重叠", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "double-payer",
    name: "双单用户",
    email: "double@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { createProOrder, grantSubscriptionForPaidOrder } = await import("../lib/payment-service");
  const first = await createProOrder("double-payer");
  const second = await createProOrder("double-payer");

  const results = await Promise.all([
    grantSubscriptionForPaidOrder({
      outTradeNo: first.id,
      tradeNo: "trade-a",
      amountCents: PRO_PACK_PRICE_CENTS,
    }),
    grantSubscriptionForPaidOrder({
      outTradeNo: second.id,
      tradeNo: "trade-b",
      amountCents: PRO_PACK_PRICE_CENTS,
    }),
  ]);
  assert.deepEqual(results.sort(), ["granted", "granted"]);

  const rows = await database
    .select()
    .from(subscription)
    .where(eq(subscription.userId, "double-payer"));
  assert.equal(rows.length, 2);

  const sorted = rows.sort(
    (a, b) => a.currentPeriodStart.getTime() - b.currentPeriodStart.getTime()
  );
  const earlier = sorted[0]!;
  const later = sorted[1]!;
  assert.ok(
    later.currentPeriodStart.getTime() >= earlier.currentPeriodEnd.getTime() - 1000,
    "第二单必须从第一单到期时间往后接，不能重叠"
  );
  const totalDays =
    (later.currentPeriodEnd.getTime() - earlier.currentPeriodStart.getTime()) / DAY_MS;
  assert.ok(totalDays >= PRO_PACK_DAYS * 2 - 0.01, `两单应给满 ${PRO_PACK_DAYS * 2} 天，实际 ${totalDays}`);
});
