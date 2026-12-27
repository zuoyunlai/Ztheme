import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme } from "../db/schema";

const globalRef = globalThis as typeof globalThis & {
  __zthemeDb?: unknown;
  __testHeaders?: Headers;
  __zthemeCacheCalls?: unknown[][];
};

const moduleWithHooks = nodeModule as typeof nodeModule & {
  registerHooks(hooks: {
    resolve: (
      specifier: string,
      context: unknown,
      nextResolve: (specifier: string, context: unknown) => unknown
    ) => unknown;
    load: (
      url: string,
      context: unknown,
      nextLoad: (url: string, context: unknown) => unknown
    ) => unknown;
  }): { deregister(): void };
};

/**
 * 社区列表/详情的缓存与点赞态：
 * - filter=all 的公共列表缓存键不包含 userId（所有用户共享同一份缓存）；
 * - 点赞态在缓存外按当前用户叠加，登录用户看到自己的点赞、匿名用户为 false；
 * - filter=mine 这类天然按用户过滤的查询才把 userId 放进缓存键。
 */
test("社区列表缓存不按 userId 分片，点赞态在缓存外叠加", async (t) => {
  const hooks = moduleWithHooks.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/headers") {
        return { url: "test:next-headers", shortCircuit: true };
      }
      if (specifier === "next/cache") {
        return { url: "test:next-cache", shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "test:next-headers") {
        return {
          format: "module",
          source:
            "export async function headers() { return globalThis.__testHeaders ?? new Headers(); }",
          shortCircuit: true,
        };
      }
      if (url === "test:next-cache") {
        return {
          format: "module",
          source:
            "export function revalidateTag() {} export function unstable_cache(fn) { return (...args) => { (globalThis.__zthemeCacheCalls ??= []).push(args); return fn(...args); }; }",
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });

  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
  process.env.BETTER_AUTH_SECRET = "community-cache-test-secret-with-enough-length-123456";

  t.after(async () => {
    delete globalRef.__testHeaders;
    delete globalRef.__zthemeCacheCalls;
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const email = `community-cache-${Date.now()}@example.com`;
  const response = await auth.api.signUpEmail({
    body: {
      name: "缓存用户",
      email,
      password: "community-cache-test-password",
    },
    asResponse: true,
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  globalRef.__testHeaders = new Headers({ cookie });

  const session = await auth.api.getSession({ headers: globalRef.__testHeaders });
  assert.ok(session?.user.id);
  const userId = session.user.id;

  const now = new Date();
  await database.insert(theme).values([
    {
      id: "cache-theme-a",
      userId,
      name: "主题 A",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "cache-theme-b",
      userId,
      name: "主题 B",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values([
    {
      id: "cache-community-a",
      themeId: "cache-theme-a",
      userId,
      publishedAt: now,
    },
    {
      id: "cache-community-b",
      themeId: "cache-theme-b",
      userId,
      publishedAt: new Date(now.getTime() - 1000),
    },
  ]);

  const { toggleLikeTheme, getCommunityThemes, getCommunityDataForTheme } = await import(
    "../actions/community-themes"
  );
  const liked = await toggleLikeTheme("cache-community-a");
  assert.ok(liked.success);

  // 登录用户：A 已点赞、B 未点赞
  const asUser = await getCommunityThemes("popular", undefined, 20, "all");
  const likedState = new Map(asUser.themes.map((item) => [item.id, item.isLikedByMe]));
  assert.equal(likedState.get("cache-community-a"), true);
  assert.equal(likedState.get("cache-community-b"), false);

  // 公共列表的缓存键（参数第 6 个是 scopeUserId）与用户无关
  const publicCalls = (globalRef.__zthemeCacheCalls ?? []).filter(
    (args) => args[0] === "popular"
  );
  assert.ok(publicCalls.length > 0);
  assert.ok(publicCalls.every((args) => args[5] === null));

  // 匿名用户看到同一份公共列表，但点赞态全部为 false
  delete globalRef.__testHeaders;
  const anonymous = await getCommunityThemes("popular", undefined, 20, "all");
  assert.ok(anonymous.themes.every((item) => item.isLikedByMe === false));

  // 详情：登录用户看到已点赞，匿名用户看到 false
  globalRef.__testHeaders = new Headers({ cookie });
  const detailAsUser = await getCommunityDataForTheme("cache-theme-a");
  assert.equal(detailAsUser?.isLikedByMe, true);
  const detailOther = await getCommunityDataForTheme("cache-theme-b");
  assert.equal(detailOther?.isLikedByMe, false);
  delete globalRef.__testHeaders;
  const detailAnonymous = await getCommunityDataForTheme("cache-theme-a");
  assert.equal(detailAnonymous?.isLikedByMe, false);

  // filter=mine 天然按用户过滤：缓存键里带 scopeUserId
  globalRef.__testHeaders = new Headers({ cookie });
  const mine = await getCommunityThemes("popular", undefined, 20, "mine");
  assert.equal(mine.themes.length, 2);
  const mineCall = (globalRef.__zthemeCacheCalls ?? [])
    .filter((args) => args[0] === "popular" && args[3] === "mine")
    .at(-1);
  assert.ok(mineCall);
  assert.equal(mineCall[5], userId);
});
