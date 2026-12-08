import assert from "node:assert/strict";
import { test } from "node:test";

import { POPULAR_FONTS } from "../utils/fonts/popular";

test("五个分类与字体选择器一致", () => {
  assert.deepEqual(Object.keys(POPULAR_FONTS).sort(), [
    "display",
    "handwriting",
    "monospace",
    "sans-serif",
    "serif",
  ]);
});

test("每条记录的 category 与所在分类一致，字段类型合法", () => {
  for (const [category, fonts] of Object.entries(POPULAR_FONTS)) {
    assert.ok(fonts.length > 0, category);
    for (const font of fonts) {
      assert.equal(font.category, category, font.family);
      assert.ok(font.family.trim().length > 0);
      assert.equal(typeof font.variable, "boolean", font.family);
      assert.ok(font.variants.length > 0, font.family);
      for (const variant of font.variants) {
        assert.match(variant, /^\d+$/, `${font.family} 的字重必须是数字字符串`);
      }
    }
  }
});

test("同一分类内没有重复家族", () => {
  for (const [category, fonts] of Object.entries(POPULAR_FONTS)) {
    const families = fonts.map((font) => font.family);
    assert.equal(new Set(families).size, families.length, category);
  }
});
