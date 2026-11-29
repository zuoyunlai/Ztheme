import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { defaultThemeState } from "../config/theme";
import { oauthApp, oauthToken, theme, user } from "../db/schema";

function request(path: string, accessToken?: string) {
  return new NextRequest(`http://localhost${path}`, {
    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
  });
}

test("v1 接口只返回本人主题，并严格区分缺 scope、无令牌与已撤销", async (t) => {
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
  await database.insert(user).values([
    {
      id: "v1-owner",
      name: "主题主人",
      email: "v1-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "v1-other",
      name: "其他用户",
      email: "v1-other@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await database.insert(oauthApp).values({
    id: "v1-app",
    name: "v1 客户端",
    clientId: "v1-client",
    clientSecretHash: "unused-for-bearer-tests",
    redirectUris: ["https://client.example.com/callback"],
    scopes: ["themes:read", "profile:read"],
    createdAt: now,
    updatedAt: now,
  });

  await database.insert(theme).values([
    {
      id: "v1-owner-theme-1",
      userId: "v1-owner",
      name: "本人主题一",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "v1-owner-theme-2",
      userId: "v1-owner",
      name: "本人主题二",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "v1-other-theme",
      userId: "v1-other",
      name: "他人主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const { hashToken, claimRefreshToken, createTokenPair } = await import("../lib/oauth");
  const themesToken = await createTokenPair("v1-app", "v1-owner", ["themes:read"]);
  const profileToken = await createTokenPair("v1-app", "v1-owner", ["profile:read"]);

  const listRoute = await import("../app/api/v1/themes/route");
  const detailRoute = await import("../app/api/v1/themes/[themeId]/route");
  const meRoute = await import("../app/api/v1/me/route");

  // 列表：只有本人两套主题
  const listResponse = await listRoute.GET(request("/api/v1/themes", themesToken.access_token));
  assert.equal(listResponse.status, 200);
  const listBody = await listResponse.json();
  assert.deepEqual(
    (listBody.data as Array<{ id: string }>).map((row) => row.id).sort(),
    ["v1-owner-theme-1", "v1-owner-theme-2"]
  );
  assert.equal(listBody.pagination.total, 2);

  // 分页：limit/offset 生效，非法参数返回 400
  const pageResponse = await listRoute.GET(
    request("/api/v1/themes?limit=1&offset=1", themesToken.access_token)
  );
  assert.equal(pageResponse.status, 200);
  const pageBody = await pageResponse.json();
  assert.equal((pageBody.data as unknown[]).length, 1);
  assert.deepEqual(pageBody.pagination, { limit: 1, offset: 1, total: 2 });

  for (const query of ["limit=0", "limit=101", "offset=-1", "limit=abc"]) {
    const bad = await listRoute.GET(
      request("/api/v1/themes?" + query, themesToken.access_token)
    );
    assert.equal(bad.status, 400, query);
  }

  // 详情：本人 200，他人 404（不暴露存在性）
  const ownDetail = await detailRoute.GET(
    request("/api/v1/themes/v1-owner-theme-1", themesToken.access_token),
    { params: Promise.resolve({ themeId: "v1-owner-theme-1" }) }
  );
  assert.equal(ownDetail.status, 200);

  const otherDetail = await detailRoute.GET(
    request("/api/v1/themes/v1-other-theme", themesToken.access_token),
    { params: Promise.resolve({ themeId: "v1-other-theme" }) }
  );
  assert.equal(otherDetail.status, 404);

  // 作用域：只有 themes:read 不能读 profile
  const forbidden = await meRoute.GET(request("/api/v1/me", themesToken.access_token));
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).error, "insufficient_scope");

  // profile:read 可以读本人资料
  const profile = await meRoute.GET(request("/api/v1/me", profileToken.access_token));
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).data.email, "v1-owner@example.com");

  // 无令牌 401
  const anonymous = await listRoute.GET(request("/api/v1/themes"));
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error, "invalid_token");

  // 撤销后同一访问令牌立即失效
  const [tokenRow] = await database
    .select({ id: oauthToken.id })
    .from(oauthToken)
    .where(eq(oauthToken.accessTokenHash, hashToken(themesToken.access_token)));
  assert.ok(tokenRow);
  assert.equal(await claimRefreshToken(tokenRow.id), true);

  const revoked = await listRoute.GET(request("/api/v1/themes", themesToken.access_token));
  assert.equal(revoked.status, 401);
});
