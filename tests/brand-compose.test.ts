import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import {
  applyBrandAwareChange,
  composeBrandStyles,
  createBrandFromBase,
} from "../utils/brand-compose";
import { defaultPresets } from "../utils/theme-presets";

const base = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"]!.styles;

test("新建品牌只复制颜色，不含字体与圆角", () => {
  const brand = createBrandFromBase(base);
  assert.ok(Object.keys(brand.light).length > 20);
  assert.equal("font-sans" in brand.light, false);
  assert.equal("radius" in brand.light, false);
});

test("合成视图用品牌颜色覆盖默认集", () => {
  const withBrand = {
    ...base,
    brands: { acme: { light: { primary: "#111111" }, dark: {} } },
  } as ThemeStyles;
  const view = composeBrandStyles(withBrand, "acme");
  assert.equal(view.light.primary, "#111111");
  assert.equal(composeBrandStyles(withBrand, null).light.primary, base.light.primary);
});

test("颜色改动写品牌、排版改动写默认集", () => {
  const withBrand = {
    ...base,
    brands: { acme: { light: { primary: "#111111" }, dark: {} } },
  } as ThemeStyles;
  const view = composeBrandStyles(withBrand, "acme");
  const nextView = { ...view, light: { ...view.light, primary: "#222222", "font-sans": "Inter" } };
  const applied = applyBrandAwareChange(withBrand, view, nextView, "acme");
  assert.equal(applied.brands?.acme!.light.primary, "#222222");
  assert.equal(applied.light.primary, base.light.primary);
  assert.equal(applied.light["font-sans"], "Inter");
  assert.equal("font-sans" in (applied.brands?.acme.light ?? {}), false);
});
test("没有选中品牌时，整份改动原样采用", () => {
  const view = composeBrandStyles(base, null);
  const nextView = { ...view, light: { ...view.light, primary: "#333333" } };
  const applied = applyBrandAwareChange(base, view, nextView, null);
  assert.equal(applied, nextView);
  assert.equal(applied.brands, base.brands);
});

test("品牌 id 不存在时也原样采用，不凭空造一个品牌", () => {
  const view = composeBrandStyles(base, "nope");
  const nextView = { ...view, light: { ...view.light, primary: "#444444" } };
  const applied = applyBrandAwareChange(base, view, nextView, "nope");
  assert.equal(applied, nextView);
  assert.equal(applied.brands?.nope, undefined);
});

test("品牌只覆盖深色时，浅色仍回落到默认集", () => {
  const withBrand = {
    ...base,
    brands: { acme: { light: {}, dark: { primary: "#121212" } } },
  } as ThemeStyles;
  const view = composeBrandStyles(withBrand, "acme");
  assert.equal(view.light.primary, base.light.primary);
  assert.equal(view.dark.primary, "#121212");
});

test("合成与拆分都不修改入参（纯函数）", () => {
  const withBrand = {
    ...base,
    brands: { acme: { light: { primary: "#111111" }, dark: {} } },
  } as ThemeStyles;
  const snapshot = JSON.stringify(withBrand);
  const view = composeBrandStyles(withBrand, "acme");
  applyBrandAwareChange(
    withBrand,
    view,
    { ...view, light: { ...view.light, primary: "#555555" } },
    "acme"
  );
  assert.equal(JSON.stringify(withBrand), snapshot);
});
