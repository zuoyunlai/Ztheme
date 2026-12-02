import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { aiUsage, user } from "../db/schema";

/**
 * R-01：额度「先扣后调、失败不退还」的回归。
 *
 * 覆盖 refundAiUsage 的全部语义：free 档回退计数器、pro 档只标记、
 * 重复退额幂等、越权退额无效、不存在的行无效。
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

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
});

after(async () => {
  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  delete globalRef.__zthemeDb;
  await client.close();
});

const usedOf = async (id: string) =>
  (await database.select({ used: user.aiRequestsUsed }).from(user).where(eq(user.id, id)))[0]
    ?.used ?? 0;

const tierOf = async (id: string) =>
  (await database.select({ tier: aiUsage.tier }).from(aiUsage).where(eq(aiUsage.id, id)))[0]?.tier;

test("失败调用退还额度：free 退计数器、pro 不动、重复与越权无效", async () => {
  const now = new Date();
  await database.insert(user).values([
    {
      id: "free-user",
      name: "免费用户",
      email: "free@example.com",
      emailVerified: false,
      aiRequestsUsed: 1,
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
    },
  ]);

  const { refundAiUsage } = await import("../lib/ai-usage-core");

  // free 档：行被标成 refunded，免费额度计数器回退 1
  assert.equal(await refundAiUsage("free-user", "usage-free"), true);
  assert.equal(await usedOf("free-user"), 0);
  assert.equal(await tierOf("usage-free"), "refunded");

  // 重复退额是幂等的：计数器不会被减第二次，也不会减成负数
  assert.equal(await refundAiUsage("free-user", "usage-free"), false);
  assert.equal(await usedOf("free-user"), 0);

  // pro 档本来就没占免费额度：只标记，不动计数器
  assert.equal(await refundAiUsage("pro-user", "usage-pro"), true);
  assert.equal(await usedOf("pro-user"), 0);
  assert.equal(await tierOf("usage-pro"), "refunded");

  // 越权：不能退别人的行
  assert.equal(await refundAiUsage("free-user", "usage-pro"), false);
  assert.equal(await usedOf("pro-user"), 0);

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
    },
  ]);

  const { refundAiUsage, getAllTimeRequestCount, getFreeTierRequestCount } =
    await import("../lib/ai-usage-core");

  await refundAiUsage("count-user", "failed-1");

  // 失败的调用不该计入用户的请求总数
  assert.equal(await getAllTimeRequestCount("count-user"), 1);
  // 免费额度计数只数 free 档的「成功占用」——refunded 不是 free
  assert.equal(await getFreeTierRequestCount("count-user"), 1);

  // 但流水行仍在，可以对账（只看本用户的行：文件级共享实例里有别的用例的数据）
  const rows = await database.select().from(aiUsage).where(eq(aiUsage.userId, "count-user"));
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.id === "failed-1")?.tier, "refunded");
});
