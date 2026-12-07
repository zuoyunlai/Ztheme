import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, themeLike } from "../db/schema";

const globalRef = globalThis as typeof globalThis & {
  __zthemeDb?: unknown;
  __testHeaders?: Headers;
};

// Node 测试不在 Next 请求作用域内；仅替换请求上下文与缓存副作用，
// Better Auth 会话校验和点赞 SQL 仍执行真实实现。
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

test("并发点赞与取消后，缓存计数和真实点赞行保持一致", async (t) => {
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
            "export function revalidateTag() {} export function unstable_cache(fn) { return fn; }",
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
  process.env.BETTER_AUTH_SECRET = "community-like-test-secret-with-enough-length";

  t.after(async () => {
    delete globalRef.__testHeaders;
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const response = await auth.api.signUpEmail({
    body: {
      name: "点赞用户",
      email: "like-user@example.com",
      password: "test-password-123",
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
  await database.insert(theme).values({
    id: "liked-theme",
    userId,
    name: "待点赞主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(communityTheme).values({
    id: "liked-community-theme",
    themeId: "liked-theme",
    userId,
    publishedAt: now,
  });

  const { toggleLikeTheme } = await import("../actions/community-themes");
  const assertConsistent = async () => {
    const likes = await database
      .select()
      .from(themeLike)
      .where(eq(themeLike.themeId, "liked-community-theme"));
    const [saved] = await database
      .select({ likeCount: communityTheme.likeCount })
      .from(communityTheme)
      .where(eq(communityTheme.id, "liked-community-theme"));
    assert.ok(saved);
    assert.equal(saved.likeCount, likes.length);
    return likes.length;
  };

  const initialLike = await toggleLikeTheme("liked-community-theme");
  assert.ok(initialLike.success);
  assert.equal(await assertConsistent(), 1);

  // 从已点赞状态并发切换，覆盖删除与计数递减。
  const fromLiked = await Promise.all(
    Array.from({ length: 12 }, () => toggleLikeTheme("liked-community-theme"))
  );
  assert.ok(fromLiked.every((result) => result.success));
  await assertConsistent();

  // 归一到未点赞，再从该状态并发切换，覆盖插入冲突与计数递增。
  if ((await assertConsistent()) === 1) {
    const reset = await toggleLikeTheme("liked-community-theme");
    assert.ok(reset.success);
  }
  assert.equal(await assertConsistent(), 0);

  const fromUnliked = await Promise.all(
    Array.from({ length: 12 }, () => toggleLikeTheme("liked-community-theme"))
  );
  assert.ok(fromUnliked.every((result) => result.success));
  await assertConsistent();
});
