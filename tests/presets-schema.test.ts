import assert from "node:assert/strict";
import test from "node:test";

import { themeStylesSchema } from "../types/theme";
import { mergeThemeStylesWithDefaults } from "../utils/theme-styles";
import { defaultPresets } from "../utils/theme-presets";

test("所有内置预设补完默认值后都能通过主题 schema", () => {
  for (const [id, preset] of Object.entries(defaultPresets)) {
    const merged = mergeThemeStylesWithDefaults(preset.styles);
    const result = themeStylesSchema.safeParse(merged);
    assert.ok(
      result.success,
      id + " 未通过：" + (result.success ? "" : JSON.stringify(result.error.issues.slice(0, 3)))
    );
  }
});

test("补默认值不会丢掉品牌集", () => {
  const preset = Object.values(defaultPresets)[0]!.styles;
  const withBrand = { ...preset, brands: { acme: { light: { primary: "#111111" }, dark: {} } } };
  const merged = mergeThemeStylesWithDefaults(withBrand as never);
  assert.equal((merged as { brands?: unknown }).brands !== undefined, true);
});
