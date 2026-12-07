import assert from "node:assert/strict";
import test from "node:test";

import { clampChromaToSrgb, isInSrgb } from "../utils/color-gamut";

/**
 * OKLCH → sRGB 收口：越界颜色只降饱和度（明度与色相不动），
 * 用二分找最大可行色度，而不是逐通道截断（那会漂色相）。
 */

test("已在 sRGB 内的颜色原样返回", () => {
  for (const [L, C, H] of [
    [0.5, 0.02, 250],
    [0.98, 0.01, 90],
    [0.5, 0.15, 140],
  ] as const) {
    assert.equal(isInSrgb(L, C, H), true, `${L}/${C}/${H}`);
    assert.equal(clampChromaToSrgb(L, C, H), C);
  }
});

test("越界颜色被收到 sRGB 边界，且结果本身在色域内", () => {
  for (const [L, C, H] of [
    [0.5, 0.5, 250],
    [0.7, 0.4, 30],
    [0.5, 0.4, 140],
  ] as const) {
    assert.equal(isInSrgb(L, C, H), false, `${L}/${C}/${H}`);
    const clamped = clampChromaToSrgb(L, C, H);
    assert.ok(clamped > 0 && clamped < C, `clamped=${clamped}`);
    assert.equal(isInSrgb(L, clamped, H), true, `clamped 后应回到色域内 ${L}/${clamped}/${H}`);
  }
});

test("收口取的是最大可行色度：再高一点就出界", () => {
  const clamped = clampChromaToSrgb(0.5, 0.5, 250);
  assert.equal(isInSrgb(0.5, clamped + 0.01, 250), false);
});

test("零/负/非有限色度一律归零", () => {
  assert.equal(clampChromaToSrgb(0.5, 0, 250), 0);
  assert.equal(clampChromaToSrgb(0.5, -0.1, 250), 0);
  assert.equal(clampChromaToSrgb(0.5, Number.NaN, 250), 0);
  assert.equal(clampChromaToSrgb(0.5, Number.POSITIVE_INFINITY, 250), 0);
});
