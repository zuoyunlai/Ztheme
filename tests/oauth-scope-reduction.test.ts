import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, oauthAuthorizationCode, user } from "../db/schema";

test("授权码里的 scope 超出应用当前注册范围时不能兑换", async (t) => {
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
    id: "scope-user",
    name: "Scope 用户",
    email: "scope-user@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { hashSecret } = await import("../lib/oauth");
  const clientId = "scope-client";
  const clientSecret = "scope-client-secret";
  const redirectUri = "https://client.example.com/callback";
  await database.insert(oauthApp).values({
    id: "scope-app",
    name: "只读客户端",
    clientId,
    clientSecretHash: await hashSecret(clientSecret),
    redirectUris: [redirectUri],
    // 应用当前只被批准读；早先签发的 code 带了写权限
    scopes: ["themes:read"],
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(oauthAuthorizationCode).values({
    id: "scope-code",
    codeHash: createHash("sha256").update("scope-escalated-code").digest("hex"),
    appId: "scope-app",
    userId: "scope-user",
    scopes: ["themes:read", "themes:write"],
    redirectUri,
    expiresAt: new Date(now.getTime() + 60_000),
    createdAt: now,
  });

  const { POST } = await import("../app/api/oauth/token/route");
  const body = new FormData();
  body.set("grant_type", "authorization_code");
  body.set("client_id", clientId);
  body.set("client_secret", clientSecret);
  body.set("code", "scope-escalated-code");
  body.set("redirect_uri", redirectUri);

  const response = await POST(
    new NextRequest("http://localhost/api/oauth/token", { method: "POST", body })
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "invalid_grant");
});
