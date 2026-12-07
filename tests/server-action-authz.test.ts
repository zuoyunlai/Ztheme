import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { eq } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { theme, user } from "../db/schema";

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

test("主题相关 Server Action 不得接受客户端传入的 actingUserId", async (t) => {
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
  process.env.BETTER_AUTH_SECRET = "server-action-authz-test-secret-with-enough-length";

  t.after(async () => {
    resetDbForTests(null);
    hooks.deregister();
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "victim",
    name: "受害者",
    email: "victim@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values({
    id: "victim-theme",
    userId: "victim",
    name: "受害者主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });

  const { createTheme, updateTheme } = await import("../actions/themes");
  const { getThemeVersionDiff, listThemeVersions } = await import("../actions/theme-versions");
  const forged = { actingUserId: "victim" };

  // 过期/缺失会话只返回空列表，不把 500 噪声抛给编辑器预设加载
  const { getThemes } = await import("../actions/themes");
  assert.deepEqual(await getThemes(), []);

  await assert.rejects(
    () =>
      (createTheme as unknown as (a: unknown, b: unknown) => Promise<unknown>)(
        { name: "伪造主题", styles: defaultThemeState.styles },
        forged
      ),
    (error: unknown) => (error as Error)?.name === "UnauthorizedError"
  );
  const victimThemes = await database.select().from(theme).where(eq(theme.userId, "victim"));
  assert.equal(victimThemes.length, 1, "无会话时不得以 actingUserId 创建任何主题");

  await assert.rejects(
    () =>
      (updateTheme as unknown as (a: unknown, b: unknown) => Promise<unknown>)(
        { id: "victim-theme", name: "被篡改" },
        forged
      ),
    (error: unknown) => (error as Error)?.name === "UnauthorizedError"
  );
  const [unchanged] = await database
    .select({ name: theme.name })
    .from(theme)
    .where(eq(theme.id, "victim-theme"));
  assert.ok(unchanged);
  assert.equal(unchanged.name, "受害者主题");

  const versions = await (
    listThemeVersions as unknown as (a: unknown, b: unknown) => Promise<{ success: boolean }>
  )("victim-theme", forged);
  assert.equal(versions.success, false, "无会话时不得读取他人版本历史");

  const diff = await (
    getThemeVersionDiff as unknown as (
      a: unknown,
      b: unknown,
      c: unknown,
      d: unknown
    ) => Promise<{ success: boolean }>
  )("victim-theme", 1, 2, forged);
  assert.equal(diff.success, false, "无会话时不得读取他人版本差异");
});

test("use server 模块不得导出接受 userId 的内部写函数", async () => {
  const aiUsage = await import("../actions/ai-usage");
  for (const name of [
    "recordAIUsage",
    "tryConsumeFreeQuota",
    "tryConsumeFeatureQuota",
    "updateAIUsageTokens",
    "getMyAllTimeRequestCount",
  ]) {
    assert.equal(
      name in aiUsage,
      false,
      `${name} 接受调用方传入的 userId，不能出现在客户端可调用的 use server 模块里`
    );
  }
});
