import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import * as culori from "culori";

import {
  contrastHex,
  hslHex,
  hslOf,
  isChromatic,
  labDist,
  luminance,
  oklchToHex,
  srgbToLab,
} from "../scripts/lib/color.mjs";

/**
 * 转换器颜色原语的锚点。
 *
 * 作用不是复述实现，而是钉住两件事：
 *  1. 抽到 scripts/lib/color.mjs 后公式没有漂移（与 culori 交叉比对 + 真实预设语料）；
 *  2. HSL 阶梯依赖的 hslOf/hslHex 往返在整数色值上成立（面层修补就是靠这两步加明度）。
 */

type Preset = { styles?: { light?: Record<string, string>; dark?: Record<string, string> } };
const presets = JSON.parse(
  readFileSync(join(process.cwd(), "data", "theme-presets.json"), "utf8")
) as Record<string, Preset>;

const hexCorpus = new Set<string>();
for (const preset of Object.values(presets)) {
  for (const scheme of ["light", "dark"] as const) {
    for (const value of Object.values(preset.styles?.[scheme] ?? {})) {
      if (/^#[0-9a-f]{6}$/i.test(value)) hexCorpus.add(value.toLowerCase());
    }
  }
}

const hexViaCulori = (src: string): string | null => {
  const parsed = culori.parse(src);
  if (!parsed) return null;
  const rgb = culori.rgb(parsed);
  const to8 = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return "#" + to8(rgb.r) + to8(rgb.g) + to8(rgb.b);
};

test("oklchToHex 对真实语料与 culori 逐位一致", () => {
  assert.ok(hexCorpus.size > 500, "语料太小，说明读取预设有问题");
  let sampled = 0;
  for (let l = 0.05; l <= 0.99; l += 0.07) {
    for (let c = 0; c <= 0.3; c += 0.05) {
      for (let h = 0; h < 360; h += 25) {
        const src = `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h})`;
        assert.equal(oklchToHex(src), hexViaCulori(src), src);
        sampled += 1;
      }
    }
  }
  assert.ok(sampled > 1000);
});

test("oklchToHex 保留旧的输入口径：hex 直通、非法抛错", () => {
  assert.equal(oklchToHex("#ABC"), "#aabbcc");
  assert.equal(oklchToHex("#2B72E5"), "#2b72e5");
  assert.throws(() => oklchToHex("rgb(1, 2, 3)"), /无法解析颜色/);
  assert.throws(() => oklchToHex("oklch(nope)"), /无法解析颜色/);
});

test("luminance / contrastHex 与 culori 一致，非法输入不冒充达标", () => {
  for (const hex of hexCorpus) {
    const ours = luminance(hex);
    const theirs = culori.wcagLuminance(culori.parse(hex)!);
    assert.ok(ours !== null && Math.abs(ours - theirs) < 1e-12, hex);
  }
  assert.equal(luminance("#fff"), null, "3 位 hex 在旧实现里就是 null，保持原样");
  assert.equal(luminance("oklch(0.5 0.1 200)"), null);
  assert.equal(contrastHex("#fff", "#000000"), null);
  assert.ok(Math.abs((contrastHex("#000000", "#ffffff") ?? 0) - 21) < 1e-12);
});

test("srgbToLab 与 culori lab65 的偏差在矩阵精度内", () => {
  for (const hex of hexCorpus) {
    const [l = 0, a = 0, b = 0] = srgbToLab(hex);
    const ref = culori.lab65(culori.parse(hex)!);
    const delta = Math.hypot(l - ref.l, a - ref.a, b - ref.b);
    assert.ok(delta < 0.05, `${hex} 偏差 ${delta}`);
  }
  assert.equal(labDist([0, 0, 0], [3, 4, 0]), 5);
});

test("hslOf / hslHex 阶梯往返在整数色值上误差 ≤ 1/255", () => {
  assert.deepEqual(hslOf("#ff0000"), [0, 1, 0.5]);
  assert.deepEqual(hslOf("#808080").slice(0, 2), [0, 0]);
  const channelDelta = (a: string, b: string) =>
    Math.max(...[1, 3, 5].map((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
  for (const hex of hexCorpus) {
    const [h, s, l] = hslOf(hex);
    assert.ok(channelDelta(hslHex(h, s, l), hex) <= 1, hex);
  }
});

test("isChromatic 只认有彩色的强调色", () => {
  assert.equal(isChromatic("#ff0000"), true);
  assert.equal(isChromatic("#808080"), false);
  assert.equal(isChromatic("#000000"), false);
  assert.equal(isChromatic("#ffffff"), false);
});
