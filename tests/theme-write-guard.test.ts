import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { theme, themeVersion, user } from "../db/schema";
import type { ThemeStyles } from "../types/theme";
import { ValidationError } from "../types/errors";

test("创建主题时拒绝不安全的令牌值且不落库", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "guard-user",
    name: "守卫用户",
    email: "guard@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { createThemeForUser, updateThemeForUser } = await import("../lib/theme-service");

  const unsafe = structuredClone(defaultThemeState.styles) as ThemeStyles;
  unsafe.light["font-sans"] = "Arial;position:fixed;inset:0";

  await assert.rejects(
    () => createThemeForUser("guard-user", { name: "注入主题", styles: unsafe }),
    (error) => error instanceof ValidationError
  );
  assert.equal((await database.select().from(theme)).length, 0, "非法值不得落库");

  const safe = structuredClone(defaultThemeState.styles) as ThemeStyles;
  const created = await createThemeForUser("guard-user", { name: "正常主题", styles: safe });
  assert.equal(created.success, true);
  if (!created.success) return;

  const badUpdate = structuredClone(defaultThemeState.styles) as ThemeStyles;
  badUpdate.light.radius = "0.5rem}body{display:none}";

  await assert.rejects(
    () => updateThemeForUser("guard-user", { id: created.data.id, styles: badUpdate }),
    (error) => error instanceof ValidationError
  );
  const [unchanged] = await database.select().from(theme);
  assert.ok(unchanged);
  assert.equal(unchanged.name, "正常主题");

  // 历史版本里可能残留写入门槛上线前的注入值：回滚时也不得写回主表
  const unsafeVersion = structuredClone(defaultThemeState.styles) as ThemeStyles;
  unsafeVersion.light["font-sans"] = "Arial;position:fixed";
  await database.insert(themeVersion).values({
    id: "unsafe-version",
    themeId: created.data.id,
    version: 99,
    name: "注入版本",
    styles: unsafeVersion,
    createdAt: new Date(),
  });

  const { restoreThemeVersionForUser } = await import("../lib/theme-version-service");
  const restore = await restoreThemeVersionForUser("guard-user", created.data.id, 99);
  assert.equal(restore.success, false);
  const [afterRestore] = await database.select().from(theme);
  assert.ok(afterRestore);
  assert.equal(afterRestore.styles.light["font-sans"], defaultThemeState.styles.light["font-sans"]);
});
