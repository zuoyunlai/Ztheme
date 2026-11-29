import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { oauthApp, oauthToken, user } from "../db/schema";

test("应用停用后，已签发的 Bearer 令牌立即失效", async (t) => {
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
    id: "active-check-user",
    name: "令牌用户",
    email: "active-check@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(oauthApp).values({
    id: "active-check-app",
    name: "令牌客户端",
    clientId: "active-check-client",
    clientSecretHash: "unused",
    redirectUris: ["https://client.example.com/callback"],
    scopes: ["themes:read"],
    createdAt: now,
    updatedAt: now,
  });

  const { hashToken, resolveUserFromBearerToken } = await import("../lib/oauth");
  await database.insert(oauthToken).values({
    id: "active-check-token",
    accessTokenHash: hashToken("raw-access-token"),
    refreshTokenHash: hashToken("raw-refresh-token"),
    appId: "active-check-app",
    userId: "active-check-user",
    scopes: ["themes:read"],
    accessTokenExpiresAt: new Date(now.getTime() + 3600_000),
    refreshTokenExpiresAt: new Date(now.getTime() + 7200_000),
    createdAt: now,
    updatedAt: now,
  });

  const before = await resolveUserFromBearerToken("Bearer raw-access-token");
  assert.equal(before?.userId, "active-check-user");

  await database
    .update(oauthApp)
    .set({ isActive: false })
    .where(eq(oauthApp.id, "active-check-app"));

  const after = await resolveUserFromBearerToken("Bearer raw-access-token");
  assert.equal(after, null);
});
