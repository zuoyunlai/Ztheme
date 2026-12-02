import assert from "node:assert/strict";
import test from "node:test";

import { normalizeColorInput } from "../utils/color-input";

test("接受 hex / rgb / hsl / oklch / 命名色", () => {
  for (const ok of [
    "#112233",
    "#abc",
    "#11223344",
    "rgb(17, 34, 51)",
    "hsl(210 70% 13%)",
    "oklch(0.3 0.05 250)",
    "red",
  ]) {
    assert.equal(normalizeColorInput(ok), ok);
  }
});

test("裸 hex 自动补 #", () => {
  assert.equal(normalizeColorInput("112233"), "#112233");
  assert.equal(normalizeColorInput("abc"), "#abc");
});

test("非法值与空值返回 null", () => {
  for (const bad of ["zzz", "blue-500", "", "   "]) {
    assert.equal(normalizeColorInput(bad), null);
  }
});
