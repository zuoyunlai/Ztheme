import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, user } from "../db/schema";

/**
 * OAuth 读端与吊销端点的 handler 级契约：
 * - userinfo：令牌缺失/失效 401，缺 profile:read 403，正常返回扁平资料；
 * - app-info：client_id 缺失/未知/已停用均为 400，正常返回公开元数据；
 * - revoke（RFC 7009）：必须带客户端凭据；错误 secret 401；吊销后原令牌立即失效；
 *   重复吊销仍返回 200（幂等）。
 */

function bearerRequest(path: string, accessToken?: string) {
  return new NextRequest(`http://localhost${path}`, {
    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
  });
}

function formRequest(path: string, fields: Record<string, string>) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

async function oauthErrorOf(response: Response) {
  const body = (await response.json()) as { error?: string; error_description?: string };
  assert.equal(response.headers.get("cache-control"), "no-store");
  return body;
}

test("OAuth userinfo / app-info / revoke 的鉴权与幂等契约", async (t) => {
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
    id: "endpoint-user",
    name: "端点用户",
    email: "endpoint-user@example.com",
    emailVerified: false,
    image: "https://cdn.example.com/avatar.png",
    createdAt: now,
    updatedAt: now,
  });

  const { hashSecret, createTokenPair } = await import("../lib/oauth");
  const clientSecret = "endpoint-client-secret";
  await database.insert(oauthApp).values([
    {
      id: "endpoint-app",
      name: "端点测试应用",
      description: "用于 handler 级契约测试",
      clientId: "endpoint-client",
      clientSecretHash: await hashSecret(clientSecret),
      redirectUris: ["https://client.example.com/callback"],
      scopes: ["profile:read", "themes:read"],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "endpoint-app-disabled",
      name: "已停用应用",
      clientId: "endpoint-client-disabled",
      clientSecretHash: await hashSecret(clientSecret),
      redirectUris: ["https://client.example.com/callback"],
      scopes: ["profile:read"],
      isActive: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const profileToken = await createTokenPair("endpoint-app", "endpoint-user", ["profile:read"]);
  const themesOnlyToken = await createTokenPair("endpoint-app", "endpoint-user", ["themes:read"]);

  const userinfo = await import("../app/api/oauth/userinfo/route");
  const appInfo = await import("../app/api/oauth/app-info/route");
  const revoke = await import("../app/api/oauth/revoke/route");

  // --- userinfo ---
  const anonymous = await userinfo.GET(bearerRequest("/api/oauth/userinfo"));
  assert.equal(anonymous.status, 401);
  assert.equal((await oauthErrorOf(anonymous)).error, "invalid_token");

  const wrongScope = await userinfo.GET(
    bearerRequest("/api/oauth/userinfo", themesOnlyToken.access_token)
  );
  assert.equal(wrongScope.status, 403);
  assert.equal((await oauthErrorOf(wrongScope)).error, "insufficient_scope");

  const profile = await userinfo.GET(
    bearerRequest("/api/oauth/userinfo", profileToken.access_token)
  );
  assert.equal(profile.status, 200);
  assert.deepEqual(await profile.json(), {
    sub: "endpoint-user",
    name: "端点用户",
    email: "endpoint-user@example.com",
    email_verified: false,
    picture: "https://cdn.example.com/avatar.png",
  });

  // --- app-info ---
  const missingClient = await appInfo.GET(
    new NextRequest("http://localhost/api/oauth/app-info")
  );
  assert.equal(missingClient.status, 400);
  assert.equal((await oauthErrorOf(missingClient)).error, "invalid_request");

  for (const clientId of ["endpoint-client-unknown", "endpoint-client-disabled"]) {
    const unknown = await appInfo.GET(
      new NextRequest(`http://localhost/api/oauth/app-info?client_id=${clientId}`)
    );
    assert.equal(unknown.status, 400, clientId);
    assert.equal((await oauthErrorOf(unknown)).error, "invalid_client");
  }

  const appMetadata = await appInfo.GET(
    new NextRequest("http://localhost/api/oauth/app-info?client_id=endpoint-client")
  );
  assert.equal(appMetadata.status, 200);
  assert.deepEqual(await appMetadata.json(), {
    name: "端点测试应用",
    description: "用于 handler 级契约测试",
    scopes: ["profile:read", "themes:read"],
  });

  // --- revoke ---
  const missingToken = await revoke.POST(
    formRequest("/api/oauth/revoke", { client_id: "endpoint-client", client_secret: clientSecret })
  );
  assert.equal(missingToken.status, 400);
  assert.equal((await oauthErrorOf(missingToken)).error, "invalid_request");

  // 无可信 IP 又没带 client_id：限流无法分维度，按 R-05 失败关闭（503）
  const noDimension = await revoke.POST(
    formRequest("/api/oauth/revoke", { token: profileToken.access_token })
  );
  assert.equal(noDimension.status, 503);
  assert.equal(((await noDimension.json()) as { error?: string }).error, "temporarily_unavailable");
  assert.equal(noDimension.headers.get("retry-after"), "60");

  // 带 client_id（限流维度可用）但不带 secret：客户端鉴权失败 401
  const missingClientAuth = await revoke.POST(
    formRequest("/api/oauth/revoke", {
      token: profileToken.access_token,
      client_id: "endpoint-client",
    })
  );
  assert.equal(missingClientAuth.status, 401);
  assert.equal((await oauthErrorOf(missingClientAuth)).error, "invalid_client");

  const wrongSecret = await revoke.POST(
    formRequest("/api/oauth/revoke", {
      token: profileToken.access_token,
      client_id: "endpoint-client",
      client_secret: "not-the-secret",
    })
  );
  assert.equal(wrongSecret.status, 401);
  assert.equal((await oauthErrorOf(wrongSecret)).error, "invalid_client");

  const revoked = await revoke.POST(
    formRequest("/api/oauth/revoke", {
      token: profileToken.access_token,
      client_id: "endpoint-client",
      client_secret: clientSecret,
    })
  );
  assert.equal(revoked.status, 200);

  // 吊销后原 bearer 立即失效
  const afterRevoke = await userinfo.GET(
    bearerRequest("/api/oauth/userinfo", profileToken.access_token)
  );
  assert.equal(afterRevoke.status, 401);
  assert.equal((await oauthErrorOf(afterRevoke)).error, "invalid_token");

  // RFC 7009：重复吊销不报错
  const revokeAgain = await revoke.POST(
    formRequest("/api/oauth/revoke", {
      token: profileToken.access_token,
      client_id: "endpoint-client",
      client_secret: clientSecret,
    })
  );
  assert.equal(revokeAgain.status, 200);
});
