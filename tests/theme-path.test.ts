import assert from "node:assert/strict";
import { test } from "node:test";

import { isJsonThemeId, normalizeThemeId, themeCanonicalPath } from "../lib/theme-path";

test("主题 id 剥离 .json 后缀", () => {
  assert.equal(normalizeThemeId("modern-minimal.json"), "modern-minimal");
});

test("主题 canonical 路径不含 .json", () => {
  assert.equal(themeCanonicalPath("modern-minimal.json"), "/themes/modern-minimal");
});

test("未知主题 id 原样保留", () => {
  assert.equal(normalizeThemeId("not-a-theme"), "not-a-theme");
});

test("识别 .json 主题请求", () => {
  assert.equal(isJsonThemeId("modern-minimal.json"), true);
  assert.equal(isJsonThemeId("modern-minimal"), false);
});
