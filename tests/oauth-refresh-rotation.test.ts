import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { oauthApp, oauthToken, user } from "../db/schema";

test("刷新令牌只能轮换一次，并发重放只放行一个请求", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "refresh-user",
    name: "刷新用户",
    email: "refresh-user@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { hashSecret, hashToken, claimRefreshToken, createTokenPair } = await import(
    "../lib/oauth"
  );
  const clientId = "refresh-client";
  const clientSecret = "refresh-client-secret";
  await database.insert(oauthApp).values({
    id: "refresh-app",
    name: "刷新客户端",
    clientId,
    clientSecretHash: await hashSecret(clientSecret),
    redirectUris: ["https://client.example.com/callback"],
    scopes: ["themes:read"],
    createdAt: now,
    updatedAt: now,
  });

  const issued = await createTokenPair("refresh-app", "refresh-user", ["themes:read"]);

  const { POST } = await import("../app/api/oauth/token/route");
  const refresh = () => {
    const body = new FormData();
    body.set("grant_type", "refresh_token");
    body.set("client_id", clientId);
    body.set("client_secret", clientSecret);
    body.set("refresh_token", issued.refresh_token);
    return POST(
      new NextRequest("http://localhost/api/oauth/token", { method: "POST", body })
    );
  };

  // 同一刷新令牌并发提交：轮换必须只有一个成功者
  const responses = await Promise.all(Array.from({ length: 8 }, refresh));
  const succeeded = responses.filter((response) => response.status === 200);
  assert.equal(succeeded.length, 1);

  for (const response of responses.filter((item) => item.status !== 200)) {
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_grant");
  }

  const rows = await database.select().from(oauthToken);
  assert.equal(rows.length, 2);
  assert.equal(rows.filter((row) => row.revokedAt === null).length, 1);

  // 顺序重放也必须失败，避免并发之外的重复兑换路径
  const replay = await refresh();
  assert.equal(replay.status, 400);
  assert.equal((await replay.json()).error, "invalid_grant");

  // 直接验证占用语义：同一行第二次占用必定失败
  const secondIssued = await createTokenPair("refresh-app", "refresh-user", ["themes:read"]);
  const [secondRow] = await database
    .select()
    .from(oauthToken)
    .where(eq(oauthToken.refreshTokenHash, hashToken(secondIssued.refresh_token)));
  assert.ok(secondRow);
  assert.equal(await claimRefreshToken(secondRow.id), true);
  assert.equal(await claimRefreshToken(secondRow.id), false);
});
