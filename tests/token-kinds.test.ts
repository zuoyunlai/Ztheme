import assert from "node:assert/strict";
import { test } from "node:test";
import { isColorToken } from "../utils/token-kinds";

test("颜色令牌返回 true（含派生色）", () => {
  for (const key of ["primary", "primary-foreground", "card", "background", "chart-1", "sidebar"]) {
    assert.equal(isColorToken(key), true, key);
  }
});

test("排版/尺寸类令牌返回 false", () => {
  for (const key of [
    "radius",
    "font-sans",
    "font-heading",
    "tracking-tight",
    "spacing",
    "letter-spacing",
    "shadow-color",
    "leading-normal",
  ]) {
    assert.equal(isColorToken(key), false, key);
  }
});

test("匹配大小写不敏感", () => {
  assert.equal(isColorToken("RADIUS"), false);
  assert.equal(isColorToken("Font-Sans"), false);
  assert.equal(isColorToken("PRIMARY"), true);
});
