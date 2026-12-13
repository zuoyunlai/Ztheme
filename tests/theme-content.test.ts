import assert from "node:assert/strict";
import { test } from "node:test";

import {
  KEY_COLOR_TOKENS,
  relatedThemeSlugs,
  themeKeyColors,
} from "../lib/theme-content";
import type { ThemeStyles } from "../types/theme";
import { defaultPresets } from "../utils/theme-presets";

test("核心色板覆盖固定令牌并读取亮暗值", () => {
  const preset = defaultPresets["modern-minimal"];
  assert.ok(preset);
  const styles = preset.styles as ThemeStyles;
  const colors = themeKeyColors(styles);

  assert.equal(colors.length, KEY_COLOR_TOKENS.length);
  const background = colors.find((color) => color.token === "background");
  assert.ok(background);
  assert.equal(background.light, styles.light.background);
  assert.equal(background.dark, styles.dark.background);
  assert.ok(colors.every((color) => color.token.length > 0));
});

test("相关主题从当前主题之后开始并循环", () => {
  const slugs = ["a", "b", "c", "d"];
  assert.deepEqual(relatedThemeSlugs("b", slugs, 2), ["c", "d"]);
  assert.deepEqual(relatedThemeSlugs("d", slugs, 2), ["a", "b"]);
});

test("相关主题去重且排除自身", () => {
  assert.deepEqual(relatedThemeSlugs("a", ["a", "b", "b", "c"], 5), ["b", "c"]);
});

test("未知当前主题时按原顺序取前几个", () => {
  assert.deepEqual(relatedThemeSlugs("x", ["a", "b", "c"], 2), ["a", "b"]);
});
