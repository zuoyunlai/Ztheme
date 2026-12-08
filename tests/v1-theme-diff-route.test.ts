import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { defaultThemeState } from "../config/theme";
import { oauthApp, theme, themeVersion, user } from "../db/schema";
import type { ThemeStyles } from "../types/theme";

/**
 * GET /api/v1/themes/<id>/diff 的 handler 回归。
 *
 * 业务口径：差异读取走 OAuth `themes:read`；版本号必须是正整数（缺省与小数
 * 都算无效 → 400 invalid_request）；他人主题、版本不存在一律 404 not_found，
 * 不暴露主题是否存在。server action 的归属校验已在 theme-version-diff 覆盖，
 * 这里只验 HTTP 层的鉴权/参数/状态码映射。
 */

const params = (themeId: string) => ({ params: Promise.resolve({ themeId }) });

function request(query: string, accessToken?: string) {
  return new NextRequest(`http://localhost/api/v1/themes/diff-theme/diff${query}`, {
    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {},
  });
}

test("v1 主题差异：OAuth 鉴权、版本号校验与 400/404 映射", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values([
    {
      id: "diff-route-owner",
      name: "主题主人",
      email: "diff-route-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "diff-route-other",
      name: "其他用户",
      email: "diff-route-other@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await database.insert(oauthApp).values({
    id: "diff-route-app",
    name: "差异读取客户端",
    clientId: "diff-route-client",
    clientSecretHash: "unused-for-bearer-tests",
    redirectUris: ["https://client.example.com/callback"],
    scopes: ["themes:read", "profile:read"],
    createdAt: now,
    updatedAt: now,
  });

  await database.insert(theme).values([
    {
      id: "diff-route-own",
      userId: "diff-route-owner",
      name: "本人主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "diff-route-foreign",
      userId: "diff-route-other",
      name: "他人主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const v2Styles = structuredClone(defaultThemeState.styles) as ThemeStyles;
  v2Styles.light.primary = "#101010";
  await database.insert(themeVersion).values([
    {
      id: "diff-route-v1",
      themeId: "diff-route-own",
      version: 1,
      name: "本人主题",
      styles: defaultThemeState.styles,
      createdAt: now,
    },
    {
      id: "diff-route-v2",
      themeId: "diff-route-own",
      version: 2,
      name: "本人主题",
      styles: v2Styles,
      createdAt: new Date(now.getTime() + 1000),
    },
  ]);

  const { createTokenPair } = await import("../lib/oauth");
  const readToken = await createTokenPair("diff-route-app", "diff-route-owner", ["themes:read"]);
  const profileToken = await createTokenPair("diff-route-app", "diff-route-owner", [
    "profile:read",
  ]);

  const { GET } = await import("../app/api/v1/themes/[themeId]/diff/route");

  // 无令牌：401，且按 RFC 6749 不允许缓存
  const anonymous = await GET(request("?from=1&to=2"), params("diff-route-own"));
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error, "invalid_token");
  assert.equal(anonymous.headers.get("cache-control"), "no-store");

  // 缺 themes:read：403
  const forbidden = await GET(
    request("?from=1&to=2", profileToken.access_token),
    params("diff-route-own")
  );
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).error, "insufficient_scope");

  // 缺省 / 非整数 / 小于 1 的版本号：400 invalid_request
  for (const query of ["", "?from=1", "?from=abc&to=2", "?from=0&to=2", "?from=1&to=1.5"]) {
    const bad = await GET(request(query, readToken.access_token), params("diff-route-own"));
    assert.equal(bad.status, 400, query || "(no query)");
    const body = await bad.json();
    assert.equal(body.error, "invalid_request", query);
    assert.match(body.error_description, /无效的版本号/);
  }

  // 空主题 ID：400，错误文案与版本号区分开
  const emptyId = await GET(request("?from=1&to=2", readToken.access_token), params(""));
  assert.equal(emptyId.status, 400);
  assert.match((await emptyId.json()).error_description, /缺少主题 ID/);

  // 他人主题：404，不暴露存在性
  const foreign = await GET(
    request("?from=1&to=2", readToken.access_token),
    params("diff-route-foreign")
  );
  assert.equal(foreign.status, 404);
  assert.equal((await foreign.json()).error, "not_found");

  // 本人主题但版本不存在（仅 v1/v2）：404
  const missingVersion = await GET(
    request("?from=1&to=9", readToken.access_token),
    params("diff-route-own")
  );
  assert.equal(missingVersion.status, 404);
  assert.equal((await missingVersion.json()).error, "not_found");

  // 正常差异：200，只报 primary 变化
  const ok = await GET(request("?from=1&to=2", readToken.access_token), params("diff-route-own"));
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.deepEqual(okBody.data.summary, { added: 0, removed: 0, changed: 1 });
  assert.equal(okBody.data.changes[0].token, "primary");
  assert.equal(okBody.data.name.changed, false);

  // 同号版本对比：允许，返回空 diff 而不是报错
  const same = await GET(request("?from=2&to=2", readToken.access_token), params("diff-route-own"));
  assert.equal(same.status, 200);
  assert.deepEqual((await same.json()).data.summary, { added: 0, removed: 0, changed: 0 });
});
