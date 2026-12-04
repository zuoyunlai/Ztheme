import assert from "node:assert/strict";
import test from "node:test";

import { converter } from "culori";

import { adjustBrandsByOklch, adjustColorByOklch } from "../utils/hsl-adjust";

const oklch = converter("oklch");
const L = (hex: string) => oklch(hex)?.l ?? 0;
const C = (hex: string) => oklch(hex)?.c ?? 0;
const H = (hex: string) => oklch(hex)?.h ?? 0;
/** 有符号最短角差 */
const hueDelta = (from: number, to: number) => ((to - from + 540) % 360) - 180;

test("色相变化会改变颜色且仍是 hex", () => {
  const out = adjustColorByOklch("#4f46e5", 60, 1, 1);
  assert.match(out, /^#[0-9a-f]{6}$/i);
  assert.notEqual(out.toLowerCase(), "#4f46e5");
});

test("明度缩放按 OKLCH 的 L 走：0.8 就该是 0.8 倍", () => {
  // 旧实现用的是 HSL 的 l，同一档在不同色相上偏差可达 0.11；这里钉住感知口径
  for (const input of ["#737373", "#7033ff", "#22c55e", "#f59e0b"]) {
    const before = L(input);
    const after = L(adjustColorByOklch(input, 0, 1, 0.8));
    assert.ok(Math.abs(after - before * 0.8) < 0.01, input + "：" + before.toFixed(3) + " → " + after.toFixed(3));
  }
});

test("无彩色也要能调明度（旧 HSL 实现在这里直接失效）", () => {
  // 灰色的 HSL 色相是 undefined，旧实现算不出来、原样返回；OKLCH 没有这个问题
  const gray = "#737373";
  const dimmed = adjustColorByOklch(gray, 0, 1, 0.8);
  assert.notEqual(dimmed.toLowerCase(), gray);
  assert.ok(L(dimmed) < L(gray) - 0.05, L(gray).toFixed(2) + " → " + L(dimmed).toFixed(2));
});

test("色相 +60° 在 OKLCH 上就转 60°，不是 HSL 的 60°", () => {
  const base = "#4f46e5";
  const rotated = adjustColorByOklch(base, 60, 1, 1);
  const delta = hueDelta(H(base), H(rotated));
  assert.ok(Math.abs(delta - 60) < 5, "实际转了 " + delta.toFixed(1) + "°");
  // 只转色相时明度基本不动
  assert.ok(Math.abs(L(rotated) - L(base)) < 0.02, L(base).toFixed(3) + " → " + L(rotated).toFixed(3));
});

test("饱和度归零后成为无彩色", () => {
  const grayed = adjustColorByOklch("#4f46e5", 0, 0, 1);
  assert.ok(C(grayed) < 0.005, "chroma 应为 0，实际 " + C(grayed).toFixed(4));
});

test("越界色收口后仍在 sRGB 内，且色相不漂", () => {
  const out = adjustColorByOklch("oklch(0.62 0.34 15)", 0, 1.6, 1);
  const c = oklch(out);
  assert.ok(c && c.l !== undefined);
  assert.ok((c?.c ?? 1) <= 0.34 + 1e-6, "色度不应被放大到越界");
  const delta = hueDelta(15, H(out));
  assert.ok(Math.abs(delta) < 6, "色相漂了 " + delta.toFixed(1) + "°");
});

test("品牌集按同一组参数调整，且非颜色键保持原样", () => {
  const brands = {
    acme: { light: { primary: "#4f46e5", radius: "0.5rem" }, dark: { primary: "#111111" } },
  };
  const out = adjustBrandsByOklch(brands as never, {
    hueShift: 30,
    saturationScale: 1,
    lightnessScale: 1,
  });
  assert.ok(out?.acme, "品牌集不能丢");
  assert.match(out!.acme.light.primary as string, /^#[0-9a-f]{6}$/i);
  assert.equal(out!.acme.light.radius, "0.5rem");
});

test("没有品牌集时原样返回", () => {
  assert.equal(
    adjustBrandsByOklch(undefined, { hueShift: 1, saturationScale: 1, lightnessScale: 1 }),
    undefined
  );
});
