import assert from "node:assert/strict";
import { test } from "node:test";
import { THEME_TAG_LABELS, themeTagLabel } from "../utils/theme-tag-labels";

test("已知标签映射为中文名", () => {
  assert.equal(themeTagLabel("colorful"), "多彩");
  assert.equal(themeTagLabel("high-contrast"), "高对比");
  assert.equal(themeTagLabel("glassmorphism"), "玻璃拟态");
  assert.equal(themeTagLabel("e-commerce"), "电商");
});

test("未知标签原样返回", () => {
  assert.equal(themeTagLabel("not-a-tag"), "not-a-tag");
  assert.equal(themeTagLabel(""), "");
});

test("标签表完整：49 个键且值均为非空字符串", () => {
  const entries = Object.entries(THEME_TAG_LABELS);
  assert.equal(entries.length, 49);
  for (const [key, value] of entries) {
    assert.equal(typeof value, "string", key);
    assert.ok(value.length > 0, key);
  }
});
