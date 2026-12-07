import assert from "node:assert/strict";
import test from "node:test";

import * as culori from "culori";

import {
  contrastRatio,
  evaluateThemeContrast,
  luminance,
  unknownReason,
} from "../utils/contrast-check";

// 这组断言的目的：锁住「同一份判定，四种颜色写法给同一个数」。
// 2026-11-27 之前 CLI 只认 hex/oklch，rgb/hsl/命名色全部被静默跳过并报「全部达标」。
test("同一颜色的四种写法给出同一个对比度", () => {
  const conv = (mode: string) => {
    const c = culori.converter(mode as never)({
      mode: "rgb",
      r: 204 / 255,
      g: 204 / 255,
      b: 204 / 255,
    });
    return String(culori.formatCss(c));
  };
  const variants: [string, string][] = [
    ["#ffffff", "#cccccc"],
    ["rgb(255 255 255)", "rgb(204 204 204)"],
    ["white", "#cccccc"],
    ["#ffffff", conv("hsl")],
    ["#ffffff", conv("oklch")],
    ["hsl(0 0% 100%)", "#cccccc"],
    ["oklch(1 0 0)", "#cccccc"],
  ];
  const baseline = contrastRatio("#ffffff", "#cccccc");
  assert.ok(baseline !== null, "基线应可判定");
  for (const [fg, bg] of variants) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio !== null, fg + " / " + bg + " 应可判定");
    assert.ok(
      Math.abs(ratio - baseline) < 0.01,
      fg + " / " + bg + " = " + ratio + "，基线 " + baseline
    );
  }
});

test("半透明与 color-mix 判为无法判定，不当成通过", () => {
  assert.equal(contrastRatio("transparent", "#ffffff"), null);
  assert.equal(contrastRatio("color-mix(in oklch, red 50%, blue)", "#ffffff"), null);
  assert.equal(luminance("#ffffff66"), null, "半透明白不能当纯白");
  assert.equal(unknownReason("transparent").length > 0, true);
  assert.equal(unknownReason("color-mix(in oklch, red, blue)").includes("color-mix"), true);
});

test("品牌集参与判定，报告项带品牌前缀", () => {
  const styles = {
    light: { primary: "#111111", "primary-foreground": "#eeeeee" },
    dark: { primary: "#111111", "primary-foreground": "#eeeeee" },
    brands: {
      acme: {
        light: { primary: "#ffffff", "primary-foreground": "#cccccc" },
        dark: { primary: "#ffffff", "primary-foreground": "#cccccc" },
      },
    },
  };
  const report = evaluateThemeContrast(styles, [["primary-foreground", "primary", 3]], 2.6);
  assert.deepEqual(report.fails.sort(), [
    "brand:acme dark primary-foreground/primary=1.61 < 3（控件级）",
    "brand:acme light primary-foreground/primary=1.61 < 3（控件级）",
  ]);
});

test("缺值的配对进 unknown，原因写清楚", () => {
  const report = evaluateThemeContrast(
    { light: { primary: "#ffffff" } },
    [["primary", "primary-foreground", 3]],
    2.6
  );
  assert.equal(report.fails.length, 0);
  assert.equal(report.unknown.length, 1);
  assert.ok(report.unknown[0]!.includes("缺值"), report.unknown[0]);
});
