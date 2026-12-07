import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, oauthAuthorizationCode, oauthToken, user } from "../db/schema";

test("OAuth 授权码只能兑换一次，重放返回 invalid_grant", async (t) => {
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
    id: "oauth-user",
    name: "OAuth 用户",
    email: "oauth-user@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { hashSecret } = await import("../lib/oauth");
  const clientId = "test-client";
  const clientSecret = "test-client-secret";
  const redirectUri = "https://client.example.com/callback";
  await database.insert(oauthApp).values({
    id: "oauth-app",
    name: "测试客户端",
    clientId,
    clientSecretHash: await hashSecret(clientSecret),
    redirectUris: [redirectUri],
    scopes: ["themes:read"],
    createdAt: now,
    updatedAt: now,
  });

  const codeVerifier = "test-code-verifier-with-enough-entropy";
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  await database.insert(oauthAuthorizationCode).values({
    id: "authorization-code",
    codeHash: createHash("sha256").update("single-use-code").digest("hex"),
    appId: "oauth-app",
    userId: "oauth-user",
    scopes: ["themes:read"],
    redirectUri,
    codeChallenge,
    codeChallengeMethod: "S256",
    expiresAt: new Date(now.getTime() + 60_000),
    createdAt: now,
  });

  const { POST } = await import("../app/api/oauth/token/route");
  const redeem = () => {
    const body = new FormData();
    body.set("grant_type", "authorization_code");
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);
    body.set("code", "single-use-code");
    body.set("redirect_uri", redirectUri);
    body.set("code_verifier", codeVerifier);
    return POST(new NextRequest("http://localhost/api/oauth/token", { method: "POST", body }));
  };

  const firstResponse = await redeem();
  assert.equal(firstResponse.status, 200);
  const firstBody = await firstResponse.json();
  assert.equal(firstBody.token_type, "Bearer");
  assert.ok(firstBody.access_token);
  assert.ok(firstBody.refresh_token);

  const replayResponse = await redeem();
  assert.equal(replayResponse.status, 400);
  assert.equal((await replayResponse.json()).error, "invalid_grant");

  const tokens = await database.select().from(oauthToken);
  assert.equal(tokens.length, 1);
  const [usedCode] = await database
    .select()
    .from(oauthAuthorizationCode)
    .where(eq(oauthAuthorizationCode.id, "authorization-code"));
  assert.ok(usedCode);
  assert.ok(usedCode.usedAt instanceof Date);
});
