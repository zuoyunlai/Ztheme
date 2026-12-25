import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, themeVersion } from "../db/schema";
import { MAX_FREE_THEMES } from "../lib/constants";

const globalRef = globalThis as typeof globalThis & {
  __zthemeDb?: unknown;
  __testHeaders?: Headers;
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

test("fork 只看可见性：公开可复制、他人草稿按不存在处理、匿名拒绝、取消旧上限", async (t) => {
  const hooks = moduleWithHooks.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/headers") {
        return { url: "test:next-headers", shortCircuit: true };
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
      return nextLoad(url, context);
    },
  });

  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
  process.env.BETTER_AUTH_SECRET = "theme-fork-test-secret-with-enough-length";

  t.after(async () => {
    delete globalRef.__testHeaders;
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const signUp = async (email: string) => {
    const response = await auth.api.signUpEmail({
      body: { name: email, email, password: "test-password-123" },
      asResponse: true,
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.ok(session?.user.id);
    return { userId: session.user.id, cookie };
  };

  const owner = await signUp("fork-owner@example.com");
  const forker = await signUp("fork-user@example.com");
  const limited = await signUp("fork-limited@example.com");

  const now = new Date();
  await database.insert(theme).values([
    {
      id: "fork-public-source",
      userId: owner.userId,
      name: "公开源主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "fork-private-source",
      userId: owner.userId,
      name: "他人草稿",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values({
    id: "fork-public-entry",
    themeId: "fork-public-source",
    userId: owner.userId,
    publishedAt: now,
  });

  const { forkTheme } = await import("../actions/themes");

  // 他人草稿：按不存在处理，不泄露存在性
  globalRef.__testHeaders = new Headers({ cookie: forker.cookie });
  const privateResult = await forkTheme("fork-private-source");
  assert.equal(privateResult.success, false);
  if (!privateResult.success) {
    assert.equal(privateResult.error.code, "THEME_NOT_FOUND");
  }

  // 公开主题：复制为当前用户私有副本，并写入 v1
  const publicResult = await forkTheme("fork-public-source");
  assert.equal(publicResult.success, true);
  if (!publicResult.success) return;

  const copy = publicResult.data;
  assert.notEqual(copy.id, "fork-public-source");
  assert.equal(copy.userId, forker.userId);
  assert.equal(copy.name, "公开源主题 副本");
  assert.deepEqual(copy.styles, defaultThemeState.styles);

  const versions = await database
    .select()
    .from(themeVersion)
    .where(eq(themeVersion.themeId, copy.id));
  assert.equal(versions.length, 1);
  assert.equal(versions[0]!.version, 1);

  const [source] = await database.select().from(theme).where(eq(theme.id, "fork-public-source"));
  assert.ok(source);
  assert.equal(source.userId, owner.userId);
  assert.equal(source.name, "公开源主题");

  // 匿名：未登录不能写库（与 createTheme 一致，抛 UnauthorizedError 交给客户端映射）
  delete globalRef.__testHeaders;
  await assert.rejects(
    forkTheme("fork-public-source"),
    (error) => (error as Error).name === "UnauthorizedError"
  );

  // 主题保存与分享不设上限：达到旧的 10 套上限后仍可复制
  await database.insert(theme).values(
    Array.from({ length: MAX_FREE_THEMES }, (_, index) => ({
      id: `limited-${index}`,
      userId: limited.userId,
      name: `已满 ${index}`,
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    }))
  );

  globalRef.__testHeaders = new Headers({ cookie: limited.cookie });
  const beyondOldLimit = await forkTheme("fork-public-source");
  assert.equal(beyondOldLimit.success, true);
  if (beyondOldLimit.success) {
    assert.equal(beyondOldLimit.data.userId, limited.userId);
    assert.equal(beyondOldLimit.data.name, "公开源主题 副本");
  }
});
