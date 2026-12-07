import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import { defaultPresets } from "../utils/theme-presets";
import {
  findInvalidColors,
  mergeImportedColors,
  sanitizeThemeStyles,
} from "../utils/theme-sanitize";

const base = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"]!.styles;

test("非法色回退到 fallback 并记入 dropped", () => {
  const candidate = { ...base, light: { ...base.light, primary: "zzz" } } as ThemeStyles;
  const { styles, dropped } = sanitizeThemeStyles(candidate, base);
  assert.equal(styles.light.primary, base.light.primary);
  assert.deepEqual(
    dropped.map((d) => d.key),
    ["primary"]
  );
});

test("导入落点：无品牌改默认集、有品牌只改品牌", () => {
  const withBrand = {
    ...base,
    brands: { acme: { light: { primary: "#111111" }, dark: {} } },
  } as ThemeStyles;
  const toBase = mergeImportedColors(withBrand, { primary: "#aaaaaa" }, {}, null);
  assert.equal(toBase.light.primary, "#aaaaaa");
  assert.equal(toBase.brands!.acme!.light.primary, "#111111");
  const toBrand = mergeImportedColors(withBrand, { primary: "#bbbbbb" }, {}, "acme");
  assert.equal(toBrand.light.primary, base.light.primary);
  assert.equal(toBrand.brands!.acme!.light.primary, "#bbbbbb");
});

test("findInvalidColors 只查颜色键", () => {
  const bad = findInvalidColors({ primary: "zzz", radius: "0.5rem" } as never, {} as never);
  assert.deepEqual(bad.light, ["primary"]);
});
