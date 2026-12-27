import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createHash } from "node:crypto";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import {
  aiUsage,
  oauthApp,
  oauthAuthorizationCode,
  oauthToken,
  themeAccessToken,
  user,
} from "../db/schema";

/**
 * R-08：过期数据清理的回归。
 *
 * 这些表原本只增不删：授权码、访问/刷新令牌、用量流水、已吊销的 PAT。
 * 清理必须只删「已经没有任何用途」的行，仍然有效的必须留着。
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

const NOW = new Date("2026-12-02T00:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

test("过期数据清理只删已失效的行，有效的留下", async () => {
  const { cleanupExpiredData } = await import("../lib/cleanup-expired");

  const base = new Date("2026-01-01T00:00:00Z");
  await database.insert(user).values({
    id: "cleanup-user",
    name: "清理测试用户",
    email: "cleanup@example.com",
    emailVerified: false,
    createdAt: base,
    updatedAt: base,
  });

  await database.insert(oauthApp).values({
    id: "cleanup-app",
    name: "清理测试应用",
    clientId: "cleanup-client",
    clientSecretHash: "hash",
    redirectUris: ["http://localhost/cb"],
    scopes: ["themes:read"],
    isActive: true,
    createdAt: base,
    updatedAt: base,
  });

  // 授权码：一条过期、一条还有效
  await database.insert(oauthAuthorizationCode).values([
    {
      id: "code-expired",
      codeHash: createHash("sha256").update("code-expired").digest("hex"),
      appId: "cleanup-app",
      userId: "cleanup-user",
      scopes: ["themes:read"],
      redirectUri: "http://localhost/cb",
      expiresAt: days(1),
      createdAt: days(2),
    },
    {
      id: "code-valid",
      codeHash: createHash("sha256").update("code-valid").digest("hex"),
      appId: "cleanup-app",
      userId: "cleanup-user",
      scopes: ["themes:read"],
      redirectUri: "http://localhost/cb",
      expiresAt: new Date(NOW.getTime() + 3600_000),
      createdAt: NOW,
    },
  ]);

  // 令牌：一条访问与刷新都过期、一条访问过期但刷新仍有效、一条完全有效
  await database.insert(oauthToken).values([
    {
      id: "token-all-expired",
      accessTokenHash: "h1",
      refreshTokenHash: "r1",
      appId: "cleanup-app",
      userId: "cleanup-user",
      scopes: ["themes:read"],
      accessTokenExpiresAt: days(3),
      refreshTokenExpiresAt: days(2),
      createdAt: days(4),
      updatedAt: days(4),
    },
    {
      id: "token-refresh-alive",
      accessTokenHash: "h2",
      refreshTokenHash: "r2",
      appId: "cleanup-app",
      userId: "cleanup-user",
      scopes: ["themes:read"],
      accessTokenExpiresAt: days(3),
      refreshTokenExpiresAt: new Date(NOW.getTime() + 3600_000),
      createdAt: days(4),
      updatedAt: days(4),
    },
    {
      id: "token-valid",
      accessTokenHash: "h3",
      refreshTokenHash: "r3",
      appId: "cleanup-app",
      userId: "cleanup-user",
      scopes: ["themes:read"],
      accessTokenExpiresAt: new Date(NOW.getTime() + 3600_000),
      refreshTokenExpiresAt: new Date(NOW.getTime() + 7200_000),
      createdAt: NOW,
      updatedAt: NOW,
    },
  ]);

  // 用量流水：一条 100 天前（超保留期）、一条今天
  await database.insert(aiUsage).values([
    {
      id: "usage-old",
      userId: "cleanup-user",
      modelId: "m",
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: "0",
      createdAt: days(100),
      tier: "free",
    },
    {
      id: "usage-new",
      userId: "cleanup-user",
      modelId: "m",
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: "0",
      createdAt: NOW,
      tier: "free",
    },
  ]);

  // PAT：一条吊销很久以前、一条刚吊销、一条有效
  await database.insert(themeAccessToken).values([
    {
      id: "pat-old-revoked",
      userId: "cleanup-user",
      tokenHash: "hash-old",
      createdAt: days(30),
      revokedAt: days(20),
    },
    {
      id: "pat-just-revoked",
      userId: "cleanup-user",
      tokenHash: "hash-just",
      createdAt: days(3),
      revokedAt: days(1),
    },
    {
      id: "pat-active",
      userId: "cleanup-user",
      tokenHash: "hash-active",
      createdAt: days(1),
    },
  ]);

  const result = await cleanupExpiredData({ now: NOW });

  assert.equal(result.authorizationCodes, 1);
  assert.equal(result.oauthTokens, 1);
  assert.equal(result.aiUsage, 1);
  assert.equal(result.revokedTokens, 1);

  const codes = await database.select().from(oauthAuthorizationCode);
  assert.deepEqual(
    codes.map((row) => row.id),
    ["code-valid"]
  );

  const tokens = await database.select().from(oauthToken);
  assert.deepEqual(tokens.map((row) => row.id).sort(), ["token-refresh-alive", "token-valid"]);

  const usages = await database.select().from(aiUsage);
  assert.deepEqual(
    usages.map((row) => row.id),
    ["usage-new"]
  );

  const pats = await database.select().from(themeAccessToken);
  assert.deepEqual(pats.map((row) => row.id).sort(), ["pat-active", "pat-just-revoked"]);

  // 重复执行是幂等的：第二次什么都删不到
  const second = await cleanupExpiredData({ now: NOW });
  assert.equal(second.authorizationCodes, 0);
  assert.equal(second.oauthTokens, 0);
  assert.equal(second.aiUsage, 0);
  assert.equal(second.revokedTokens, 0);
});

test("清理间隔解析与进程内定时器注册/停止", async () => {
  const {
    DEFAULT_CLEANUP_INTERVAL_MS,
    resolveCleanupIntervalMs,
    schedulePeriodicCleanup,
  } = await import("../lib/cleanup-expired");

  assert.equal(resolveCleanupIntervalMs({}), DEFAULT_CLEANUP_INTERVAL_MS);
  assert.equal(
    resolveCleanupIntervalMs({ ZTHEME_CLEANUP_INTERVAL_MINUTES: "15" }),
    15 * 60_000
  );
  // 非法值 / 0 / 负数回落到默认值，不会变成忙循环
  assert.equal(
    resolveCleanupIntervalMs({ ZTHEME_CLEANUP_INTERVAL_MINUTES: "0" }),
    DEFAULT_CLEANUP_INTERVAL_MS
  );
  assert.equal(
    resolveCleanupIntervalMs({ ZTHEME_CLEANUP_INTERVAL_MINUTES: "-3" }),
    DEFAULT_CLEANUP_INTERVAL_MS
  );
  assert.equal(
    resolveCleanupIntervalMs({ ZTHEME_CLEANUP_INTERVAL_MINUTES: "abc" }),
    DEFAULT_CLEANUP_INTERVAL_MS
  );

  const globalRef = globalThis as typeof globalThis & {
    __zthemeCleanupTimer?: ReturnType<typeof setInterval>;
  };
  const stop = schedulePeriodicCleanup(60_000);
  const timer = globalRef.__zthemeCleanupTimer;
  assert.ok(timer, "应注册定时器");
  // 重复注册不叠加
  const stopAgain = schedulePeriodicCleanup(60_000);
  assert.equal(globalRef.__zthemeCleanupTimer, timer);
  stopAgain();
  assert.equal(globalRef.__zthemeCleanupTimer, timer, "重复注册的 stop 不应停掉已注册的定时器");
  stop();
  assert.equal(globalRef.__zthemeCleanupTimer, undefined);
  stop(); // 可重复调用
});
