import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { defaultThemeState } from "../config/theme";

import { COMMUNITY_THEME_TAGS, MAX_TAGS_PER_THEME } from "../lib/constants";
import {
  findOwnedCommunityTheme,
  validateCommunityThemeTags,
} from "../lib/community-theme-service";
import { communityTheme, theme, user } from "../db/schema";

test("标签校验：超量拒绝、非法标签丢弃、合法标签原样返回", () => {
  assert.throws(
    () => validateCommunityThemeTags(Array.from({ length: MAX_TAGS_PER_THEME + 1 }, () => "minimal")),
    (error: unknown) => (error as Error)?.name === "ValidationError"
  );

  assert.deepEqual(validateCommunityThemeTags(["minimal", "retro"]), ["minimal", "retro"]);
  // 非法标签静默丢弃（AI 建议的标签本来就可能带杂项）
  assert.deepEqual(validateCommunityThemeTags(["minimal", "not-a-real-tag"]), ["minimal"]);
  assert.deepEqual(validateCommunityThemeTags([]), []);

  // 白名单里的每个标签都能通过
  for (const tag of COMMUNITY_THEME_TAGS) {
    assert.deepEqual(validateCommunityThemeTags([tag]), [tag]);
  }
});

test("社区主题归属查询：只认本人已发布的那一行", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values([
    {
      id: "ct-owner",
      name: "发布者",
      email: "ct-owner@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "ct-other",
      name: "别人",
      email: "ct-other@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);
  await database.insert(theme).values({
    id: "ct-theme",
    userId: "ct-owner",
    name: "已发布主题",
    styles: defaultThemeState.styles,
    createdAt: now,
    updatedAt: now,
  });
  await database.insert(communityTheme).values({
    id: "ct-row",
    themeId: "ct-theme",
    userId: "ct-owner",
    publishedAt: now,
  });

  const owned = await findOwnedCommunityTheme("ct-owner", "ct-theme");
  assert.ok(owned, "本人发布的应命中");
  assert.equal(owned.id, "ct-row");

  // 他人发布的主题：查不到（不泄露存在性）
  assert.equal(await findOwnedCommunityTheme("ct-other", "ct-theme"), null);
  // 未发布的主题：查不到
  assert.equal(await findOwnedCommunityTheme("ct-owner", "ct-missing"), null);
});
