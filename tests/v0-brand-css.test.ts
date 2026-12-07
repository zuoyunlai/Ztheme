import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import { defaultPresets } from "../utils/theme-presets";
import { generateV0GlobalsCss } from "../utils/registry/v0";

const styles = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"]!.styles;

test("v0 globals.css 带品牌块", () => {
  const css = generateV0GlobalsCss({
    ...styles,
    brands: { acme: { light: { primary: "#112233" }, dark: { primary: "#445566" } } },
  } as ThemeStyles);
  assert.ok(css.includes('[data-brand="acme"]'));
  assert.ok(css.includes('[data-brand="acme"].dark'));
});

test("没有品牌时不多出品牌段", () => {
  const css = generateV0GlobalsCss(styles);
  assert.equal(css.includes("data-brand"), false);
});
