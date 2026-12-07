import assert from "node:assert/strict";
import test from "node:test";

import { contrastRatio, summarizeThemeContrast } from "../utils/contrast-check";
import { defaultPresets } from "../utils/theme-presets";

test("黑白对比度是 21", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff") ?? 0), 21);
});

test("同色对比度是 1", () => {
  assert.equal(Math.round(contrastRatio("#4f46e5", "#4f46e5") ?? 0), 1);
});

test("内置预设全部无失败：42 套都过 15 组契约", () => {
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const report = summarizeThemeContrast((preset as { styles: never }).styles);
    assert.deepEqual(report.fails, [], slug + " 仍有失败：" + report.fails.join("；"));
  }
});

test("低于阈值一律算失败：控件档不再有 2.6–3.0 的边界带", () => {
  // 白字压 #9a9a9a ≈ 2.8:1：旧口径会落进 warn 带，新口径按 4.5 硬判失败
  const report = summarizeThemeContrast({
    light: { primary: "#9a9a9a", "primary-foreground": "#ffffff" },
  });
  assert.equal(report.fails.length, 1, report.fails.join("；"));
  assert.equal(report.warns.length, 0);
  assert.match(report.fails[0]!, /控件级/);
});

test("C3-a 修过的 5 对现在都过 4.5", () => {
  const pairs: [string, string][] = [
    ["#BAAB92", "#3A2B25"],
    ["#22c55e", "#1F2937"],
    ["#14b8a6", "#0A2E2A"],
    ["#ff7e5f", "#3D1F17"],
  ];
  for (const [bg, fg] of pairs) assert.ok((contrastRatio(bg, fg) ?? 0) >= 4.5, bg + " / " + fg);
});
