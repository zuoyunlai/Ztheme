import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";
import { communityTheme, theme, user } from "../db/schema";
import { ThemeNotFoundError } from "../types/errors";

test("未发布主题不可匿名读取，公开主题仍可读取", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "theme-owner",
    name: "主题作者",
    email: "theme-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(theme).values([
    {
      id: "private-theme",
      userId: "theme-owner",
      name: "未发布主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "public-theme",
      userId: "theme-owner",
      name: "公开主题",
      styles: defaultThemeState.styles,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(communityTheme).values({
    id: "public-community-theme",
    themeId: "public-theme",
    userId: "theme-owner",
    publishedAt: now,
  });

  const { getViewableTheme } = await import("../actions/themes");

  await assert.rejects(
    getViewableTheme("private-theme"),
    (error) => error instanceof ThemeNotFoundError
  );
  assert.equal((await getViewableTheme("public-theme")).id, "public-theme");
});
