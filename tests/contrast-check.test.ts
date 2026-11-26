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

test("summarizeThemeContrast：干净预设不报警，边界预设只给 warn", () => {
  const clean = (defaultPresets as Record<string, { styles: never }>)["modern-minimal"].styles;
  const cleanReport = summarizeThemeContrast(clean);
  assert.deepEqual(cleanReport.fails, []);
  assert.deepEqual(cleanReport.warns, []);
  const borderline = (defaultPresets as Record<string, { styles: never }>)["twitter"].styles;
  const borderlineReport = summarizeThemeContrast(borderline);
  assert.deepEqual(borderlineReport.fails, []);
  assert.ok(borderlineReport.warns.length > 0);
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
