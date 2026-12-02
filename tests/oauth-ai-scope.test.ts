import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, user } from "../db/schema";

/**
 * A1：OAuth 令牌作为 AI 身份的边界。
 *
 * 两套凭据体系：
 * - theme-access（PAT / 短时链接）：能力是 read / ai
 * - OAuth（第三方应用）：作用域是 themes:read / themes:write / profile:read / ai:use
 *
 * 不做映射的话，AI 端点既不接受 PAT 也不接受 OAuth，第三方应用彻底用不了 AI。
 * 映射之后，两套体系都按「能力」判定：能不能消耗额度。
 */
let client: PGlite;
let database: ReturnType<typeof drizzle>;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  process.env.AUTH_SECRET = "oauth-ai-scope-test-secret-with-enough-length";
});

after(async () => {
  resetDbForTests(null);
  await client.close();
});

test("OAuth 作用域到 theme-access 能力的映射", async () => {
  const { oauthScopesToCapabilities } = await import("../lib/oauth");

  // themes:read / themes:write 只给「读主题」，不授予消耗额度
  assert.deepEqual(oauthScopesToCapabilities(["themes:read"]), ["read"]);
  assert.deepEqual(oauthScopesToCapabilities(["themes:write"]), ["read"]);
  // profile:read 不涉及主题访问
  assert.deepEqual(oauthScopesToCapabilities(["profile:read"]), []);

  // ai:use 才授予「消耗额度」
  assert.deepEqual(oauthScopesToCapabilities(["ai:use"]), ["ai"]);
  assert.deepEqual(oauthScopesToCapabilities(["themes:read", "ai:use"]).sort(), ["ai", "read"]);
  assert.deepEqual(oauthScopesToCapabilities([]), []);
});

test("带 ai:use 的 OAuth 令牌能当 AI 身份；没有就不能", async () => {
  const { createTokenPair } = await import("../lib/oauth");
  const { resolveAiUserId } = await import("../lib/ai/route-guard");

  const now = new Date();
  await database.insert(user).values({
    id: "oauth-ai-user",
    name: "OAuth AI 用户",
    email: "oauth-ai@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  await database.insert(oauthApp).values([
    {
      id: "ai-app",
      name: "带 AI 权限的应用",
      clientId: "ai-client",
      clientSecretHash: "hash",
      redirectUris: ["http://localhost/cb"],
      scopes: ["themes:read", "ai:use"],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "readonly-app",
      name: "只读应用",
      clientId: "readonly-client",
      clientSecretHash: "hash",
      redirectUris: ["http://localhost/cb"],
      scopes: ["themes:read"],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const withAi = await createTokenPair("ai-app", "oauth-ai-user", ["themes:read", "ai:use"]);
  const readonly = await createTokenPair("readonly-app", "oauth-ai-user", ["themes:read"]);

  // 带 ai:use → 能当 AI 身份
  const aiReq = new NextRequest("http://localhost/api/ai/audit/explain", {
    headers: { authorization: `Bearer ${withAi.access_token}` },
  });
  assert.equal(await resolveAiUserId(aiReq), "oauth-ai-user");

  // 只有 themes:read → 不能当 AI 身份
  const roReq = new NextRequest("http://localhost/api/ai/audit/explain", {
    headers: { authorization: `Bearer ${readonly.access_token}` },
  });
  await assert.rejects(
    () => resolveAiUserId(roReq),
    (error: Error) => error.name === "UnauthorizedError"
  );

  // 令牌确实落在库里（确认上面的拒绝不是因为查不到令牌）
  const { resolveUserFromBearerToken } = await import("../lib/oauth");
  const resolved = await resolveUserFromBearerToken(`Bearer ${readonly.access_token}`);
  assert.ok(resolved);
  assert.equal(resolved.userId, "oauth-ai-user");
  assert.deepEqual(resolved.scopes, ["themes:read"]);
});

test("OAuth 令牌不会被当成 theme-access 令牌去查库", async () => {
  const { resolveAiUserId } = await import("../lib/ai/route-guard");

  // 一个格式上完全不是 theme-access 的令牌（既不是 zpat_ 也不是 v1./v2.）
  const weird = "x".repeat(64);
  const req = new NextRequest("http://localhost/api/ai/audit/explain", {
    headers: { authorization: `Bearer ${weird}` },
  });
  await assert.rejects(
    () => resolveAiUserId(req),
    (error: Error) => error.name === "UnauthorizedError"
  );
});
