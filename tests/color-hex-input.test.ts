import assert from "node:assert/strict";
import test from "node:test";

import { toHexColor } from "../utils/color-converter";

/**
 * 原生 `<input type="color">` 只接受 `#rrggbb`。
 * 主题令牌多是 oklch()，直接喂会被浏览器拒绝并把色块显示成黑色——
 * 这里钉住转换：能解析的转 hex，解析不了的退回 fallback（绝不塞非法值）。
 */
test("oklch / hsl / rgb / 命名色都能转成 #rrggbb", () => {
  for (const input of ["oklch(0.205 0 0)", "hsl(0 0% 20%)", "rgb(23 23 23)", "black"]) {
    const hex = toHexColor(input);
    assert.match(hex, /^#[0-9a-f]{6}$/, input + " → " + hex);
  }
  // oklch(0.205 0 0) 是一个深灰：三通道相等且落在 15–35，不钉死具体数值
  const hex = toHexColor("oklch(0.205 0 0)");
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  assert.equal(r, g);
  assert.equal(g, b);
  assert.ok(r >= 15 && r <= 35, "深灰实际值 " + r);
});

test("已经是 hex 的原样返回（小写归一）", () => {
  assert.equal(toHexColor("#AABBCC"), "#aabbcc");
  assert.equal(toHexColor("#fff"), "#ffffff");
});

test("解析不了时退回 fallback，且 fallback 自身合法", () => {
  assert.equal(toHexColor("color-mix(in oklch, red, blue)"), "#000000");
  assert.equal(toHexColor("not-a-color", "#123456"), "#123456");
  assert.equal(toHexColor("", "#abcdef"), "#abcdef");
});
