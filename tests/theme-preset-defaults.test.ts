import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultThemeState } from "../config/theme";
import {
  getBuiltInThemeStyles,
  mergePresetWithDefaults,
} from "../utils/theme-preset-defaults";
import { defaultPresets } from "../utils/theme-presets";

const defaults = defaultThemeState.styles;

test("空预设补满默认主题的全部令牌", () => {
  const merged = mergePresetWithDefaults({});
  assert.deepEqual(Object.keys(merged.light).sort(), Object.keys(defaults.light).sort());
  assert.deepEqual(Object.keys(merged.dark).sort(), Object.keys(defaults.dark).sort());
  assert.equal(merged.light.primary, defaults.light.primary);
});

test("只给 light 覆盖时，dark 继承 light 覆盖再叠加 dark 覆盖", () => {
  const merged = mergePresetWithDefaults({
    light: { primary: "#111111" },
    dark: { primary: "#222222", background: "#010101" },
  });
  assert.equal(merged.light.primary, "#111111");
  assert.equal(merged.dark.primary, "#222222");
  assert.equal(merged.dark.background, "#010101");
  const lightOnly = mergePresetWithDefaults({ light: { card: "#333333" } });
  assert.equal(lightOnly.dark.card, "#333333");
});

test("brands 是整块可选集：给了原样带上，没给则键不存在", () => {
  const brands = { ocean: { light: { primary: "#004488" } } } as never;
  const withBrands = mergePresetWithDefaults({ brands });
  assert.deepEqual(withBrands.brands, brands);
  assert.equal("brands" in mergePresetWithDefaults({}), false);
});

test("getBuiltInThemeStyles 未知主题返回 null", () => {
  assert.equal(getBuiltInThemeStyles("no-such-theme"), null);
});

test("getBuiltInThemeStyles 已知主题带 label 与补全后的样式", () => {
  const firstKey = Object.keys(defaultPresets)[0];
  assert.ok(firstKey);
  const preset = defaultPresets[firstKey];
  assert.ok(preset);
  const builtIn = getBuiltInThemeStyles(firstKey);
  assert.ok(builtIn);
  assert.equal(builtIn.name, preset.label || firstKey);
  assert.deepEqual(Object.keys(builtIn.styles.light).sort(), Object.keys(defaults.light).sort());
  assert.ok(!("brands" in builtIn.styles));
});
