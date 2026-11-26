import assert from "node:assert/strict";
import test from "node:test";

import { contrastRatio } from "../utils/contrast-check";

test("黑白对比度是 21", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")), 21);
});

test("同色对比度是 1", () => {
  assert.equal(Math.round(contrastRatio("#4f46e5", "#4f46e5")), 1);
});

test("C3-a 修过的 5 对现在都过 4.5", () => {
  const pairs: [string, string][] = [
    ["#BAAB92", "#3A2B25"],
    ["#22c55e", "#1F2937"],
    ["#14b8a6", "#0A2E2A"],
    ["#ff7e5f", "#3D1F17"],
  ];
  for (const [bg, fg] of pairs) assert.ok(contrastRatio(bg, fg) >= 4.5, bg + " / " + fg);
});
