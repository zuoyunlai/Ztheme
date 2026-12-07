import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { theme, themeVersion } from "../db/schema";
import type { ThemeStyles } from "../types/theme";
import { diffThemeVersions } from "../utils/theme-token-diff";

test("令牌级 diff 只报增删改，并按 light/dark/品牌分组", () => {
  const base = defaultThemeState.styles;

  const after = structuredClone(base) as ThemeStyles;
  after.light.primary = "#123456";
  after.dark.border = "#abcdef";
  delete (after.dark as Record<string, unknown>).ring;
  after.brands = {
    acme: { light: { primary: "#ffffff" }, dark: { primary: "#000000" } },
  };

  const diff = diffThemeVersions(
    { name: "原主题", styles: structuredClone(base) },
    { name: "新主题", styles: after }
  );

  assert.equal(diff.name.changed, true);
  assert.deepEqual(diff.summary, { added: 2, removed: 1, changed: 2 });
  assert.deepEqual(
    diff.changes.map((change) => [change.scope, change.token, change.kind]),
    [
      ["light", "primary", "changed"],
      ["dark", "border", "changed"],
      ["dark", "ring", "removed"],
      ["brand:acme:dark", "primary", "added"],
      ["brand:acme:light", "primary", "added"],
    ]
  );
});

test("删除整个品牌集时按 removed 统计", () => {
  const base = defaultThemeState.styles;
  const before = structuredClone(base) as ThemeStyles;
  before.brands = {
    acme: { light: { primary: "#ffffff" }, dark: { primary: "#000000" } },
  };

  const diff = diffThemeVersions(
    { name: "带品牌", styles: before },
    { name: "带品牌", styles: structuredClone(base) }
  );

  assert.equal(diff.summary.removed, 2);
  assert.equal(diff.summary.added, 0);
  assert.equal(diff.name.changed, false);
});

test("两版完全一致时 diff 为空", () => {
  const base = defaultThemeState.styles;
  const diff = diffThemeVersions(
    { name: "同一版", styles: structuredClone(base) },
    { name: "同一版", styles: structuredClone(base) }
  );

  assert.deepEqual(diff.changes, []);
  assert.deepEqual(diff.summary, { added: 0, removed: 0, changed: 0 });
  assert.equal(diff.name.changed, false);
});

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

test("版本差异只对归属者开放，他人读取按主题不存在处理", async (t) => {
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
  process.env.BETTER_AUTH_SECRET = "theme-diff-test-secret-with-enough-length";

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

  const owner = await signUp("diff-owner@example.com");
  const other = await signUp("diff-other@example.com");

  const now = new Date();
  await database.insert(theme).values({
    id: "diff-theme",
    userId: owner.userId,
    name: "变更主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });

  const v1Styles = defaultThemeState.styles;
  const v2Styles = structuredClone(v1Styles) as ThemeStyles;
  v2Styles.light.primary = "#101010";

  await database.insert(themeVersion).values([
    {
      id: "diff-v1",
      themeId: "diff-theme",
      version: 1,
      name: "变更主题",
      styles: v1Styles,
      createdAt: now,
    },
    {
      id: "diff-v2",
      themeId: "diff-theme",
      version: 2,
      name: "变更主题",
      styles: v2Styles,
      createdAt: new Date(now.getTime() + 1000),
    },
  ]);

  const { getThemeVersionDiff } = await import("../actions/theme-versions");

  globalRef.__testHeaders = new Headers({ cookie: owner.cookie });
  const ownResult = await getThemeVersionDiff("diff-theme", 1, 2);
  assert.equal(ownResult.success, true);
  if (!ownResult.success) return;
  assert.deepEqual(ownResult.data.summary, { added: 0, removed: 0, changed: 1 });
  assert.equal(ownResult.data.changes[0]!.token, "primary");

  globalRef.__testHeaders = new Headers({ cookie: other.cookie });
  const otherResult = await getThemeVersionDiff("diff-theme", 1, 2);
  assert.equal(otherResult.success, false);
  if (otherResult.success) return;
  assert.equal(otherResult.error.code, "THEME_NOT_FOUND");

  delete globalRef.__testHeaders;
  const anonymousResult = await getThemeVersionDiff("diff-theme", 1, 2);
  assert.equal(anonymousResult.success, false);

  const versions = await database
    .select({ version: themeVersion.version })
    .from(themeVersion)
    .where(eq(themeVersion.themeId, "diff-theme"));
  assert.equal(versions.length, 2);
});
