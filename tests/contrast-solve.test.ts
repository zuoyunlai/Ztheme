import assert from "node:assert/strict";
import test from "node:test";

import { solveForeground } from "../utils/contrast-solve";

/**
 * 求解器回归：新旧实现合并后（2026-12-07），这些值是 A/B 实测的产物。
 * 纯灰成功样本的色相归一为 0（旧实现输出的是浮点噪声 89.88，ΔE≈0）。
 */
test("沿亮度轴把前景推到达标，且保留色相", () => {
  assert.equal(solveForeground("#ffffff", "#9ca3af", 3), "oklch(0.6637 0.0192 261.32)");
});

test("纯灰前景达标后色相为 0，不再带浮点噪声", () => {
  assert.equal(solveForeground("#f5f5f5", "rgb(120,120,120)", 4.5), "oklch(0.5427 0 0)");
});

test("位移上限不够时原样返回，不硬凑达标", () => {
  assert.equal(solveForeground("#ffffff", "#9ca3af", 3, 0.01), "#9ca3af");
  assert.equal(solveForeground("#e5e7eb", "#ffffff", 4.5), "#ffffff");
});

test("无法判定的前景（透明/半透明）保持原值", () => {
  assert.equal(solveForeground("#ffffff", "transparent", 3), "transparent");
  assert.equal(solveForeground("#ffffff", "rgba(0,0,0,0.5)", 3), "rgba(0,0,0,0.5)");
});

test("hsl/rgb 输入同样参与求解与判定", () => {
  assert.equal(solveForeground("hsl(220 90% 56%)", "#cbd5e1", 4.5), "#cbd5e1");
  assert.equal(solveForeground("#ffffff", "#7dd3fc", 4.5), "#7dd3fc");
});
