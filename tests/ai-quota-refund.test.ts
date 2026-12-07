import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { aiFeatureQuota, aiUsage, user } from "../db/schema";

/**
 * R-01：额度「先扣后调、失败不退还」的回归。
 *
 * 覆盖 refundAiUsage 的全部语义：free 档回退**对应功能**的额度、
 * pro 档只标记、重复退额幂等、越权退额无效、不存在的行无效。
 * 这些都必须真跑数据库——幂等与原子性靠 SQL 保证，纯函数测不出来。
 *
 * 用文件级 before/after 共享一个 PGlite 实例：db/index.ts 的 Proxy 会把
 * 第一个访问到的实例永久缓存进模块级 `_db`，同一进程内换实例会让后续
 * 查询打到已关闭的连接上。
 */

let client: PGlite;
let database: ReturnType<typeof drizzle>;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
});

after(async () => {
  resetDbForTests(null);
  await client.close();
});

const quotaUsedOf = async (userId: string, feature: string) =>
  (
    await database
      .select({ used: aiFeatureQuota.used })
      .from(aiFeatureQuota)
      .where(and(eq(aiFeatureQuota.userId, userId), eq(aiFeatureQuota.feature, feature)))
  )[0]?.used ?? 0;

const tierOf = async (id: string) =>
  (await database.select({ tier: aiUsage.tier }).from(aiUsage).where(eq(aiUsage.id, id)))[0]?.tier;

test("失败调用退还额度：free 退对应功能档、pro 不动、重复与越权无效", async () => {
  const now = new Date();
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
  ]);

  await database.insert(aiFeatureQuota).values([
    {
      userId: "free-user",
      feature: "generate-theme",
      used: 1,
      updatedAt: now,
    },
    {
      userId: "free-user",
      feature: "enhance-prompt",
      used: 1,
      updatedAt: now,
    },
  ]);

  await database.insert(aiUsage).values([
    {
      id: "usage-free",
      userId: "free-user",
      modelId: "test-model",
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: "0",
      createdAt: now,
      tier: "free",
      feature: "generate-theme",
    },
    {
      id: "usage-pro",
      userId: "pro-user",
      modelId: "test-model",
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: "0",
      createdAt: now,
      tier: "pro",
      feature: null,
    },
  ]);

  const { refundAiUsage } = await import("../lib/ai-usage-core");

  // free 档：行被标成 refunded，对应功能的额度回退 1（其它功能不受影响）
  assert.equal(await refundAiUsage("free-user", "usage-free"), true);
  assert.equal(await quotaUsedOf("free-user", "generate-theme"), 0);
  assert.equal(await quotaUsedOf("free-user", "enhance-prompt"), 1);
  assert.equal(await tierOf("usage-free"), "refunded");

  // 重复退额是幂等的：额度不会被减第二次，也不会减成负数
  assert.equal(await refundAiUsage("free-user", "usage-free"), false);
  assert.equal(await quotaUsedOf("free-user", "generate-theme"), 0);

  // pro 档本来就没占免费额度：只标记，不动任何分档计数
  assert.equal(await refundAiUsage("pro-user", "usage-pro"), true);
  assert.equal(await quotaUsedOf("pro-user", "generate-theme"), 0);
  assert.equal(await tierOf("usage-pro"), "refunded");

  // 越权：不能退别人的行
  assert.equal(await refundAiUsage("free-user", "usage-pro"), false);
  assert.equal(await tierOf("usage-pro"), "refunded");

  // 不存在的行
  assert.equal(await refundAiUsage("free-user", "no-such-usage"), false);
});

test("退还后的用量行不计入请求总数，但保留在流水里可对账", async () => {
  const now = new Date();
  await database.insert(user).values({
    id: "count-user",
    name: "计数用户",
    email: "count@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  await database.insert(aiUsage).values([
    {
      id: "ok-1",
      userId: "count-user",
      modelId: "m",
      promptTokens: "10",
      completionTokens: "20",
      daysSinceEpoch: "0",
      createdAt: now,
      tier: "free",
      feature: "generate-theme",
    },
    {
      id: "failed-1",
      userId: "count-user",
      modelId: "m",
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: "0",
      createdAt: now,
      tier: "free",
      feature: "generate-theme",
    },
  ]);

  const { refundAiUsage, getAllTimeRequestCount } = await import("../lib/ai-usage-core");

  await refundAiUsage("count-user", "failed-1");

  // 失败的调用不该计入用户的请求总数
  assert.equal(await getAllTimeRequestCount("count-user"), 1);

  // 但流水行仍在，可以对账（只看本用户的行：文件级共享实例里有别的用例的数据）
  const rows = await database.select().from(aiUsage).where(eq(aiUsage.userId, "count-user"));
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.id === "failed-1")?.tier, "refunded");
});

test("并发退同一行：只退回一次，额度不会被减成负数", async () => {
  const now = new Date();
  await database.insert(user).values({
    id: "race-user",
    name: "并发用户",
    email: "race@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(aiFeatureQuota).values({
    userId: "race-user",
    feature: "generate-theme",
    used: 1,
    updatedAt: now,
  });
  await database.insert(aiUsage).values({
    id: "usage-race",
    userId: "race-user",
    modelId: "test-model",
    promptTokens: "0",
    completionTokens: "0",
    daysSinceEpoch: "0",
    createdAt: now,
    tier: "free",
    feature: "generate-theme",
  });

  const { refundAiUsage } = await import("../lib/ai-usage-core");
  const results = await Promise.all([
    refundAiUsage("race-user", "usage-race"),
    refundAiUsage("race-user", "usage-race"),
  ]);

  assert.equal(results.filter(Boolean).length, 1, "只有一次真正退还");
  assert.equal(await quotaUsedOf("race-user", "generate-theme"), 0);
});
