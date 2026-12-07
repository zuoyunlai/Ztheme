import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { theme, user } from "../db/schema";
import { createThemeAccessToken } from "../lib/theme-access-token";
import type { ThemeStyles } from "../types/theme";

/**
 * 私有单主题读端的安全契约：
 * - 无凭证 401；token scope 必须是 read；
 * - 令牌主人只能读自己的主题，别人的主题一律 404（不暴露存在性）；
 * - `?t=` 只接受 ≤1h 的短时令牌，Bearer 才允许长期令牌；
 * - 读出的 styles 仍经过导出清洗，历史脏值不得带出。
 */

type Ctx = { params: Promise<{ id: string }> };

function poisonedStyles(): ThemeStyles {
  const styles = structuredClone(defaultThemeState.styles) as ThemeStyles;
  styles.light["font-sans"] = "Arial;position:fixed;inset:0";
  styles.light.primary = "red;background:url(https://evil.example/x)";
  styles.brands = {
    'x"]body{display:none}': { light: { primary: "#ffffff" }, dark: {} },
  };
  return styles;
}

test("私有主题：短链 scope、归属与清洗", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const savedSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "private-theme-route-secret-with-enough-length";

  t.after(async () => {
    if (savedSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = savedSecret;
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values([
    {
      id: "private-owner",
      name: "本人",
      email: "private-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "other-owner",
      name: "别人",
      email: "other-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(theme).values([
    {
      id: "theme-a",
      userId: "private-owner",
      name: "私有一",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "theme-b",
      userId: "other-owner",
      name: "别人的主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "theme-poisoned",
      userId: "private-owner",
      name: "脏主题",
      styles: poisonedStyles(),
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const { GET } = await import("../app/r/private/themes/[id]/route");

  const call = (
    id: string,
    options: { query?: string; bearer?: string } = {}
  ): Promise<Response> => {
    const suffix = options.query ? `?t=${encodeURIComponent(options.query)}` : "";
    const headers: Record<string, string> = {};
    if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
    return GET(new Request(`http://localhost/r/private/themes/${id}${suffix}`, { headers }), {
      params: Promise.resolve({ id }),
    } satisfies Ctx);
  };

  type Item = { name?: string; error?: string; cssVars?: { light?: Record<string, string> } };

  const shortToken = createThemeAccessToken("private-owner");
  const longToken = createThemeAccessToken("private-owner", { ttlSeconds: 90 * 24 * 60 * 60 });

  // 1. 无凭证 / 坏凭证
  const anonymous = await call("theme-a");
  assert.equal(anonymous.status, 401);
  assert.equal(((await anonymous.json()) as Item).error, "链接无效或已过期");

  const expired = createThemeAccessToken("private-owner", { ttlSeconds: -120 });
  assert.equal((await call("theme-a", { bearer: expired.token })).status, 401);

  const tampered = `${shortToken.token.slice(0, -2)}xx`;
  assert.equal((await call("theme-a", { bearer: tampered })).status, 401);

  // 2. 自己的主题：Bearer 与 ?t= 都可用，.json 后缀被剥掉
  const own = await call("theme-a", { bearer: shortToken.token });
  assert.equal(own.status, 200);
  assert.equal(own.headers.get("cache-control"), "no-store");
  const ownBody = (await own.json()) as Item;
  assert.equal(ownBody.name, "私有一");
  assert.ok(ownBody.cssVars?.light?.background);

  const viaQuery = await call("theme-a", { query: shortToken.token });
  assert.equal(viaQuery.status, 200);

  const withJson = await call("theme-a.json", { bearer: shortToken.token });
  assert.equal(withJson.status, 200);

  // 3. 别人的主题 / 不存在的主题：一律 404，不暴露存在性
  const foreign = await call("theme-b", { bearer: shortToken.token });
  assert.equal(foreign.status, 404);
  assert.equal(((await foreign.json()) as Item).error, "主题不存在");

  const missing = await call("theme-missing", { bearer: shortToken.token });
  assert.equal(missing.status, 404);

  // 4. ?t= 只收短时令牌；长期令牌只能走 Bearer（R-03）
  assert.equal((await call("theme-a", { query: longToken.token })).status, 401);
  assert.equal((await call("theme-a", { bearer: longToken.token })).status, 200);

  // 5. scope 必须是 read：ai 令牌不能读私有主题
  const aiToken = createThemeAccessToken("private-owner", { scope: "ai" });
  assert.equal((await call("theme-a", { bearer: aiToken.token })).status, 401);

  // 6. 读路径仍经过导出清洗
  const poisoned = await call("theme-poisoned", { bearer: shortToken.token });
  assert.equal(poisoned.status, 200);
  const poisonedText = JSON.stringify(await poisoned.json());
  assert.ok(!poisonedText.includes("evil.example"));
  assert.ok(!poisonedText.includes("position:fixed"));
  assert.ok(!poisonedText.includes("body{display:none}"));
});
