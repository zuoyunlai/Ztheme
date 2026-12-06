import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { defaultThemeState } from "../config/theme";
import { oauthApp, oauthToken, theme, user } from "../db/schema";
import { hashToken } from "../lib/oauth";
import { POST } from "../app/api/v1/themes/route";
import { GET as GET_ONE, PATCH } from "../app/api/v1/themes/[themeId]/route";
import { GET as GET_VERSIONS } from "../app/api/v1/themes/[themeId]/versions/route";

function req(method: string, path: string, token?: string, body?: unknown) {
  return new NextRequest("http://localhost" + path, {
    method,
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

const BAD_STYLES = {
  ...defaultThemeState.styles,
  light: { ...defaultThemeState.styles.light, primary: "#cccccc", "primary-foreground": "#ffffff" },
};

test("themes:write 才能写；对比度不达标 422；只读令牌 403；他人主题 404", async (t) => {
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
      id: "w-owner",
      name: "写权限主人",
      email: "w-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "w-other",
      name: "别的用户",
      email: "w-other@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await database.insert(oauthApp).values({
    id: "w-app",
    name: "写客户端",
    clientId: "w-client",
    clientSecretHash: "unused",
    redirectUris: ["https://client.example.com/callback"],
    scopes: ["themes:read", "themes:write"],
    createdAt: now,
    updatedAt: now,
  });

  const writeToken = "w-token-write";
  const readToken = "w-token-read";
  await database.insert(oauthToken).values([
    {
      id: "w-t1",
      appId: "w-app",
      userId: "w-owner",
      accessTokenHash: hashToken(writeToken),
      refreshTokenHash: hashToken("w-r1"),
      scopes: ["themes:read", "themes:write"],
      accessTokenExpiresAt: new Date(now.getTime() + 3600_000),
      refreshTokenExpiresAt: new Date(now.getTime() + 7200_000),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "w-t2",
      appId: "w-app",
      userId: "w-owner",
      accessTokenHash: hashToken(readToken),
      refreshTokenHash: hashToken("w-r2"),
      scopes: ["themes:read"],
      accessTokenExpiresAt: new Date(now.getTime() + 3600_000),
      refreshTokenExpiresAt: new Date(now.getTime() + 7200_000),
      createdAt: now,
      updatedAt: now,
    },
  ]);

  // 别名：路由里用 "@/..."，测试里直接喂 globalThis 的 db 由 db/index 解析；见下方说明
  // 1) 不达标 → 422 且带明细，不写库
  const bad = await POST(
    req("POST", "/api/v1/themes", writeToken, { name: "不达标主题", styles: BAD_STYLES })
  );
  assert.equal(bad.status, 422, await bad.clone().text());
  const badBody = (await bad.json()) as { error: string; details: { fails: string[] } };
  assert.equal(badBody.error, "contrast_failed");
  assert.ok(badBody.details.fails.some((f) => f.includes("primary-foreground/primary")));

  const afterBad = await database.select().from(theme).where(eq(theme.userId, "w-owner"));
  assert.equal(afterBad.length, 0, "不达标时不该落库");

  // 2) 只读令牌 → 403
  const forbidden = await POST(
    req("POST", "/api/v1/themes", readToken, { name: "x", styles: defaultThemeState.styles })
  );
  assert.equal(forbidden.status, 403, await forbidden.clone().text());

  // 3) 达标 → 201
  const ok = await POST(
    req("POST", "/api/v1/themes", writeToken, {
      name: "达标主题",
      styles: defaultThemeState.styles,
    })
  );
  assert.equal(ok.status, 201, await ok.clone().text());
  const okBody = (await ok.json()) as { data: { id: string; url: string } };
  assert.ok(okBody.data.id.length > 0);
  assert.equal(okBody.data.url, "/editor/theme/" + okBody.data.id);

  // 4) 版本列表可读
  const versions = await GET_VERSIONS(req("GET", "/api/v1/themes/x/versions", writeToken), {
    params: Promise.resolve({ themeId: okBody.data.id }),
  });
  assert.equal(versions.status, 200, await versions.clone().text());
  const vBody = (await versions.json()) as { data: { version: number }[] };
  assert.ok(vBody.data.length >= 1, "创建即第一版");

  // 5) 他人主题 → 404
  await database.insert(theme).values({
    id: "w-other-theme",
    userId: "w-other",
    name: "别人的主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });
  const other = await GET_ONE(req("GET", "/api/v1/themes/w-other-theme", writeToken), {
    params: Promise.resolve({ themeId: "w-other-theme" }),
  });
  assert.equal(other.status, 404);

  // 6) PATCH 不达标 → 422，达标 → 200
  const patchBad = await PATCH(
    req("PATCH", "/api/v1/themes/x", writeToken, { styles: BAD_STYLES }),
    { params: Promise.resolve({ themeId: okBody.data.id }) }
  );
  assert.equal(patchBad.status, 422, await patchBad.clone().text());

  const patchOk = await PATCH(req("PATCH", "/api/v1/themes/x", writeToken, { name: "改名了" }), {
    params: Promise.resolve({ themeId: okBody.data.id }),
  });
  assert.equal(patchOk.status, 200, await patchOk.clone().text());
  const renamed = (await patchOk.json()) as { data: { name: string } };
  assert.equal(renamed.data.name, "改名了");
});
