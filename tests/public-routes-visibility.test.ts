import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, user } from "../db/schema";

/**
 * 公开端点的可见性契约（参数化）：
 * 私有草稿对匿名访问一律 404（不区分「不存在」与「无权」），已发布主题 200。
 * 徽章走 getPublicTheme，其余走 getViewableTheme，匿名时两者都必须是 404。
 */
test("匿名访问：私有草稿各公开端点 404，已发布主题 200", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  process.env.AUTH_SECRET = "public-routes-test-secret-with-enough-length";

  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "route-owner",
    name: "作者",
    email: "route-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values([
    {
      id: "draft-theme",
      userId: "route-owner",
      name: "私有草稿",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "public-theme",
      userId: "route-owner",
      name: "已发布主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values({
    id: "community-public",
    themeId: "public-theme",
    userId: "route-owner",
    publishedAt: now,
  });

  // 徽章路由用 unstable_cache，依赖 Next 运行时（incrementalCache），不在单测里直接调；
  // 它的 404/200 由 dev 环境的 HTTP 冒烟覆盖（草稿五条路径 404、已发布 200）。
  const routes = [
    ["单主题", "../app/r/themes/[id]/route"],
    ["规则", "../app/r/themes/[id]/rules/route"],
  ] as const;

  for (const [name, path] of routes) {
    const mod = (await import(path)) as {
      GET: (
        request: Request,
        ctx: { params: Promise<{ id: string }> }
      ) => Promise<Response>;
    };
    const call = (id: string) =>
      mod.GET(new Request(`http://localhost/r/themes/${id}`), {
        params: Promise.resolve({ id }),
      });

    const draft = await call("draft-theme");
    assert.equal(draft.status, 404, `${name}：私有草稿必须 404`);

    const draftJson = await call("draft-theme.json");
    assert.equal(draftJson.status, 404, `${name}：带 .json 的私有草稿必须 404`);
    assert.match(draftJson.headers.get("content-type") ?? "", /application\/json/);
    assert.equal((await draftJson.json()).error, "theme_not_found");

    const published = await call("public-theme");
    assert.equal(published.status, 200, `${name}：已发布主题应 200`);

    const publishedJson = await call("public-theme.json");
    assert.equal(publishedJson.status, 200, `${name}：数据库主题必须支持 .json 后缀`);
  }
});
