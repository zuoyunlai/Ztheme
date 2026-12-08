import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, user } from "../db/schema";
import type { ThemeStyles } from "../types/theme";

/**
 * 公开导出端点的 handler 级回归：
 * - 可见性：私有草稿一律 404，发布后 200；
 * - 清洗：写库时留下的历史脏值（注入串 / 非法品牌 id）不得原样出现在
 *   tokens、brands、card、platform、v0 任何一份导出里。
 *
 * 清洗单测在 theme-value-guard.test.ts；这里验证的是「每条读路径都调了它」，
 * 防止某个新端点忘记 sanitizeStylesForExport。
 */

type ThemeParams = { params: Promise<{ id: string }> };

const POISON_FONT = "Arial;position:fixed;inset:0";
const POISON_COLOR = "red;background:url(https://evil.example/x)";

function poisonedStyles(): ThemeStyles {
  const styles = structuredClone(defaultThemeState.styles) as ThemeStyles;
  styles.light["font-sans"] = POISON_FONT;
  styles.light.primary = POISON_COLOR;
  styles.brands = {
    'x"]body{display:none}': { light: { primary: "#ffffff" }, dark: {} },
    acme: { light: { primary: "oklch(0.5 0.1 20)" }, dark: {} },
  };
  return styles;
}

function assertNoPoison(body: string, label: string) {
  assert.ok(!body.includes("evil.example"), `${label}：不得带出外部 URL 注入`);
  assert.ok(!body.includes("position:fixed"), `${label}：不得带出字体注入串`);
  assert.ok(!body.includes("body{display:none}"), `${label}：不得带出非法品牌 id`);
}

test("公开导出：草稿 404、发布后 200，且历史脏值被清洗", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  process.env.AUTH_SECRET = "public-export-routes-secret-with-enough-length";

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "export-owner",
    name: "作者",
    email: "export-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values([
    {
      id: "poisoned-draft",
      userId: "export-owner",
      name: "脏草稿",
      styles: poisonedStyles(),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "poisoned-public",
      userId: "export-owner",
      name: "脏已发布",
      styles: poisonedStyles(),
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values({
    id: "poisoned-public-community",
    themeId: "poisoned-public",
    userId: "export-owner",
    publishedAt: now,
  });

  const tokens = (await import("../app/r/themes/[id]/tokens/route")) as {
    GET: (req: Request, ctx: ThemeParams) => Promise<Response>;
  };
  const brands = (await import("../app/r/themes/[id]/brands/route")) as {
    GET: (req: Request, ctx: ThemeParams) => Promise<Response>;
  };
  const card = (await import("../app/r/themes/[id]/card/route")) as {
    GET: (req: Request, ctx: ThemeParams) => Promise<Response>;
  };
  const platform = (await import("../app/r/themes/[id]/platform/route")) as {
    GET: (req: Request, ctx: ThemeParams) => Promise<Response>;
  };
  const v0 = (await import("../app/r/v0/[id]/route")) as {
    GET: (req: Request, ctx: ThemeParams) => Promise<Response>;
  };

  const call = (mod: { GET: (req: Request, ctx: ThemeParams) => Promise<Response> }, url: string) =>
    mod.GET(new Request(url), { params: Promise.resolve({ id: new URL(url).pathname.split("/")[3]! }) });

  const routes = { tokens, brands, card, platform, v0 };

  // 1) 草稿全部 404（v0 是纯文本，只断言状态）
  for (const [name, mod] of Object.entries(routes)) {
    const response = await call(mod, `http://localhost/r/themes/poisoned-draft?target=ios`);
    assert.equal(response.status, 404, `${name}：私有草稿必须 404`);
  }

  // 2) tokens：不是 JSON 里夹带注入，而是注入串已不存在
  const tokensResponse = await call(tokens, "http://localhost/r/themes/poisoned-public/tokens");
  assert.equal(tokensResponse.status, 200);
  assert.match(tokensResponse.headers.get("content-type") ?? "", /application\/json/);
  const tokensBody = await tokensResponse.text();
  assertNoPoison(tokensBody, "tokens");

  // 3) brands：非法品牌 id 被丢弃，合法品牌保留
  const brandsResponse = await call(brands, "http://localhost/r/themes/poisoned-public/brands");
  assert.equal(brandsResponse.status, 200);
  const brandsBody = (await brandsResponse.json()) as {
    count: number;
    brands: Record<string, unknown>;
  };
  assert.equal(brandsBody.count, 1);
  assert.ok(brandsBody.brands.acme);
  assertNoPoison(JSON.stringify(brandsBody), "brands");

  // 4) card：Markdown 里同样不得出现注入串
  const cardResponse = await call(card, "http://localhost/r/themes/poisoned-public/card");
  assert.equal(cardResponse.status, 200);
  assert.match(cardResponse.headers.get("content-type") ?? "", /text\/markdown/);
  assertNoPoison(await cardResponse.text(), "card");

  // 5) platform：未知 target 先 400；合法 target 输出纯文本/XML 且无注入
  const unknown = await call(
    platform,
    "http://localhost/r/themes/poisoned-public/platform?target=windows"
  );
  assert.equal(unknown.status, 400);

  const ios = await call(platform, "http://localhost/r/themes/poisoned-public/platform?target=ios");
  assert.equal(ios.status, 200);
  assert.match(ios.headers.get("content-type") ?? "", /text\/plain/);
  assertNoPoison(await ios.text(), "platform(ios)");

  const android = await call(
    platform,
    "http://localhost/r/themes/poisoned-public/platform?target=android"
  );
  assert.equal(android.status, 200);
  assert.match(android.headers.get("content-type") ?? "", /text\/xml/);
  assertNoPoison(await android.text(), "platform(android)");

  // 6) v0：公开 CORS，且输出里没有注入串
  const v0Response = await call(v0, "http://localhost/r/v0/poisoned-public");
  assert.equal(v0Response.status, 200);
  assert.equal(v0Response.headers.get("access-control-allow-origin"), "*");
  assertNoPoison(await v0Response.text(), "v0");
});
