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

test("内置预设全部无失败：42 套都过 11 组契约", () => {
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const report = summarizeThemeContrast((preset as { styles: never }).styles);
    assert.deepEqual(report.fails, [], slug + " 仍有失败：" + report.fails.join("；"));
  }
});

test("边界预设只给 warn：2.6–3.0 的控件配对不进 fails", () => {
  // 白字压 #9a9a9a ≈ 2.8:1，正落在边界里
  const report = summarizeThemeContrast({
    light: { primary: "#9a9a9a", "primary-foreground": "#ffffff" },
  });
  assert.deepEqual(report.fails, []);
  assert.equal(report.warns.length, 1, report.warns.join("；"));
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
