import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { desc, eq } from "drizzle-orm";

import { user, subscription } from "../db/schema";
import { PRO_PACK_DAYS, PRO_PACK_PRICE_CENTS } from "../lib/constants";

const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };

const DAY_MS = 24 * 60 * 60 * 1000;

// 一个测试内跑完：db 代理会缓存第一次连上的库
test("支付宝时长包：开通、幂等与续期", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  globalRef.__zthemeDb = database;

  t.after(async () => {
    delete globalRef.__zthemeDb;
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

  const {
    PaymentAmountMismatchError,
    createProOrder,
    grantSubscriptionForPaidOrder,
  } = await import("../lib/payment-service");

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
  const afterReplay = await database.select().from(subscription).where(eq(subscription.userId, "payer"));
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
    afterExtend[0].currentPeriodEnd.getTime(),
    firstEnd + PRO_PACK_DAYS * DAY_MS,
    "续期应从原到期时间往后顺延"
  );
});
