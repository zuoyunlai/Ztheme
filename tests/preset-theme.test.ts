import assert from "node:assert/strict";
import { test } from "node:test";

import { resolvePresetTheme } from "../lib/preset-theme";
import { defaultPresets } from "../utils/theme-presets";

test("内置预设可解析为主题视图", () => {
  const theme = resolvePresetTheme("modern-minimal");
  const preset = defaultPresets["modern-minimal"];
  assert.ok(theme);
  assert.ok(preset);
  assert.equal(theme.id, "modern-minimal");
  assert.equal(theme.styles, preset.styles);
  assert.equal(theme.name, "留白");
  assert.equal(theme.label, "Modern Minimal");
});

test("预设的 .json 请求解析为同一预设", () => {
  assert.equal(resolvePresetTheme("modern-minimal.json")?.id, "modern-minimal");
});

test("未知主题返回 null", () => {
  assert.equal(resolvePresetTheme("definitely-not-a-preset"), null);
});
