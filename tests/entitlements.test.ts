import { resetDbForTests, type DbExecutor } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { aiUsage, subscription, user } from "../db/schema";
import { AI_REQUEST_FREE_TIER_LIMIT } from "../lib/constants";

/**
 * 权益判定的回归测试。
 *
 * 重点是两条只有付费墙上线后才会暴露的缺陷：
 * 1. 到期的订阅仍然有效（旧判定只看 status，不看 currentPeriodEnd）
 * 2. 订阅期用量吃掉免费额度 → 用户降级后被永久锁死
 */
test("权益判定：到期即回收，且订阅期用量不吃免费额度", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  const day = 24 * 60 * 60 * 1000;

  await database.insert(user).values([
    {
      id: "free-user",
      name: "免费用户",
      email: "free@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "pro-user",
      name: "订阅用户",
      email: "pro@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "expired-user",
      name: "过期用户",
      email: "expired@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await database.insert(subscription).values([
    {
      id: "sub-pro",
      createdAt: now,
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * day),
      cancelAtPeriodEnd: false,
      startedAt: now,
      source: "manual",
      plan: "pro",
      userId: "pro-user",
    },
    {
      // 关键用例：status 还是 active，但周期已过 → 判定层必须按免费处理
      id: "sub-expired",
      createdAt: new Date(now.getTime() - 60 * day),
      status: "active",
      currentPeriodStart: new Date(now.getTime() - 60 * day),
      currentPeriodEnd: new Date(now.getTime() - 30 * day),
      cancelAtPeriodEnd: false,
      startedAt: new Date(now.getTime() - 60 * day),
      source: "manual",
      plan: "pro",
      userId: "expired-user",
    },
  ]);

  const { isProUser, getEntitlementSnapshot, getFreeAiRequestsUsed } =
    await import("../lib/entitlements");
  const { recordAIUsageForUser, tryConsumeFeatureQuota } = await import("../lib/ai-usage-core");

  // —— 判定本身 ——
  assert.equal(await isProUser("pro-user"), true, "周期内的订阅应当是 Pro");
  assert.equal(await isProUser("expired-user"), false, "过期的订阅必须按免费处理（到期即回收）");
  assert.equal(await isProUser("free-user"), false, "没有订阅的用户是免费");

  const expiredSnapshot = await getEntitlementSnapshot("expired-user");
  assert.equal(expiredSnapshot.tier, "free");
  assert.equal(expiredSnapshot.currentPeriodEnd, null);

  // —— 订阅期用量不占免费额度 ——
  await recordAIUsageForUser("pro-user", { modelId: "test-model" });
  assert.equal(await getFreeAiRequestsUsed("pro-user"), 0, "订阅期用量不得计入免费额度计数器");

  const proRows = await database.select().from(aiUsage).where(eq(aiUsage.userId, "pro-user"));
  assert.equal(proRows.length, 1);
  assert.equal(proRows[0]?.tier, "pro", "订阅期用量行应标为 pro 档");

  // —— 降级后仍有完整免费额度（不锁死） ——
  await recordAIUsageForUser("expired-user", { modelId: "test-model" });
  assert.equal(
    await getFreeAiRequestsUsed("expired-user"),
    0,
    "订阅期用量不得让降级用户的免费额度归零"
  );
  const afterDowngrade = await getEntitlementSnapshot("expired-user");
  assert.equal(
    afterDowngrade.freeAiRequestsRemaining,
    AI_REQUEST_FREE_TIER_LIMIT,
    "降级后应当仍有完整免费额度，而不是被永久锁死"
  );
  assert.equal(
    afterDowngrade.freeAiRequestsRemaining,
    afterDowngrade.freeAiByFeature["generate-theme"].remaining,
    "「剩余次数」必须与按功能明细里的生成档一致，否则 UI 会自相矛盾"
  );

  // —— 免费占用仍然严格封顶 ——
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      tryConsumeFeatureQuota({
        userId: "free-user",
        feature: "generate-theme",
        quota: AI_REQUEST_FREE_TIER_LIMIT,
        modelId: "m",
      })
    )
  );
  assert.equal(
    results.filter(Boolean).length,
    AI_REQUEST_FREE_TIER_LIMIT,
    "免费额度并发占用必须严格封顶"
  );

  const freeRows = await database.select().from(aiUsage).where(eq(aiUsage.userId, "free-user"));
  assert.equal(freeRows.length, AI_REQUEST_FREE_TIER_LIMIT);
  assert.ok(
    freeRows.every((row) => row.tier === "free"),
    "免费档用量行应标为 free 档"
  );
});

/**
 * 权益快照在 AI 热路径上每次都会调用：订阅一条查询、额度表一条查询就够了。
 *
 * 之前额度表被查了两遍（一次求加总值、一次求按功能明细），每次 AI 请求
 * 多打一条完全相同的查询。这里用计数 executor 把「查了几次」钉住。
 */
test("权益快照只查一次额度表", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const { getEntitlementSnapshot, getFreeAiRequestsUsed, getFreeAiByFeature } =
    await import("../lib/entitlements");

  let selects = 0;
  const countingExecutor = {
    select: (...args: unknown[]) => {
      selects += 1;
      return (
        database.select as unknown as (...a: unknown[]) => unknown
      ).apply(database, args);
    },
    execute: database.execute.bind(database),
  } as unknown as DbExecutor;

  selects = 0;
  await getEntitlementSnapshot("query-count-user", countingExecutor);
  assert.equal(selects, 2, "权益快照应当只有「订阅」与「额度表」两条查询");

  selects = 0;
  await getFreeAiRequestsUsed("query-count-user", countingExecutor);
  assert.equal(selects, 1, "加总值口径只需查一次额度表");

  selects = 0;
  await getFreeAiByFeature("query-count-user", countingExecutor);
  assert.equal(selects, 1, "按功能明细也只需查一次额度表");
});
