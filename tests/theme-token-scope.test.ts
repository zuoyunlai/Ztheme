import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

/**
 * R-02 / R-03：令牌 scope 与时长上限的回归。
 *
 * 改动前的载荷是 `v1.<uid>.<exp>.<sig>`——没有任何语义标记，于是
 * 「1 小时、只读、复制给 AI 助手看我的主题」这条链接令牌，
 * 放进 Authorization 头就能消耗额度、调模型、写库。
 *
 * 这里锁死四条不变量：
 *   1. 短时链接令牌 scope=read，不能当 AI 身份
 *   2. v1 兼容期令牌 scope 视为 read，同样不能当 AI 身份
 *   3. 长 TTL 令牌塞进 `?t=` 被拒（时长上限在代码里强制）
 *   4. PAT（scope 含 ai）可以当 AI 身份
 */

let client: PGlite;
let database: ReturnType<typeof drizzle>;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  process.env.AUTH_SECRET = "theme-token-scope-test-secret-with-enough-length";
});

after(async () => {
  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  delete globalRef.__zthemeDb;
  await client.close();
});

test("短时链接令牌是只读的，不能当 AI 身份", async () => {
  const { createThemeAccessToken, themeTokenHasScope } = await import(
    "../lib/theme-access-token"
  );
  const { resolveAiUserId } = await import("../lib/ai/route-guard");

  const { token } = createThemeAccessToken("owner-1", {
    ttlSeconds: 3600,
    scope: "read",
  });

  // 读私有主题：可以
  const req = new NextRequest("http://localhost/api/ai/audit/explain", {
    headers: { authorization: `Bearer ${token}` },
  });

  // 当 AI 身份：不行
  await assert.rejects(
    () => resolveAiUserId(req),
    (error: Error) => error.name === "UnauthorizedError"
  );

  // scope 判定本身
  assert.equal(themeTokenHasScope("read", "read"), true);
  assert.equal(themeTokenHasScope("read", "ai"), false);
  assert.equal(themeTokenHasScope("read,ai", "ai"), true);
});

test("v1 兼容期令牌按只读处理，不能当 AI 身份", async () => {
  const { verifyThemeAccessToken } = await import("../lib/theme-access-token");

  // 手工造一个 v1 载荷：v1.<uid>.<exp>.<sig>
  const { createHmac } = await import("node:crypto");
  const uid = Buffer.from("owner-2", "utf8").toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = `v1.${uid}.${exp}`;
  const sig = createHmac("sha256", process.env.AUTH_SECRET as string)
    .update(payload)
    .digest("base64url");
  const v1Token = `${payload}.${sig}`;

  const resolved = verifyThemeAccessToken(v1Token);
  assert.ok(resolved);
  assert.equal(resolved.userId, "owner-2");
  // 兼容期的 v1 令牌一律视为只读
  assert.equal(resolved.scope, "read");
});

test("长 TTL 令牌塞进 ?t= 被拒，短时令牌通过", async () => {
  const { createThemeAccessToken, verifyThemeAccessToken, MAX_SHORT_LINK_TTL_SECONDS } =
    await import("../lib/theme-access-token");

  const long = createThemeAccessToken("owner-3", { ttlSeconds: 90 * 24 * 3600, scope: "read" });
  const short = createThemeAccessToken("owner-3", { ttlSeconds: 3600, scope: "read" });

  // 带上限校验：90 天令牌距今远超 1 小时，被挡下
  assert.equal(
    verifyThemeAccessToken(long.token, { maxTtlSeconds: MAX_SHORT_LINK_TTL_SECONDS }),
    null
  );
  // 不带上限（Bearer 通道）：存量令牌继续可用
  assert.ok(verifyThemeAccessToken(long.token));

  // 短时令牌两条通道都通过
  assert.ok(verifyThemeAccessToken(short.token, { maxTtlSeconds: MAX_SHORT_LINK_TTL_SECONDS }));
  assert.ok(verifyThemeAccessToken(short.token));
});

test("PAT 带 ai scope，可以当 AI 身份", async () => {
  const { user } = await import("../db/schema");
  const { createDbToken, verifyDbToken } = await import("../lib/theme-access-db-token");
  const { resolveAiUserId } = await import("../lib/ai/route-guard");

  const now = new Date();
  await database.insert(user).values({
    id: "owner-4",
    name: "PAT 持有者",
    email: "owner-4@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const token = await createDbToken("owner-4", "测试用");
  const verified = await verifyDbToken(token);
  assert.ok(verified);
  assert.equal(verified.userId, "owner-4");
  assert.equal(verified.scope, "read,ai");

  const req = new NextRequest("http://localhost/api/ai/audit/explain", {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(await resolveAiUserId(req), "owner-4");
});
