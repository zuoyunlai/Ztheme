import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import { registryItemSchema } from "../utils/registry/schema";
import { generateThemeRegistryItemFromStyles } from "../utils/registry/themes";
import { defaultPresets } from "../utils/theme-presets";

const styles = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"]!.styles;

test("生成的主题 registry item 能通过本地 schema", () => {
  const item = generateThemeRegistryItemFromStyles("schema-test", styles);
  const parsed = registryItemSchema.safeParse(item);
  assert.equal(parsed.success, true, parsed.success ? "" : JSON.stringify(parsed.error.format()));
});

test("带品牌块的 registry item 仍能通过本地 schema", () => {
  const withBrand = {
    ...styles,
    brands: { acme: { light: { primary: "#112233" }, dark: { primary: "#445566" } } },
  } as ThemeStyles;
  const item = generateThemeRegistryItemFromStyles("schema-brand-test", withBrand);
  assert.equal(registryItemSchema.safeParse(item).success, true);
});

test("缺 cssVars 或取值非字符串时 schema 拒绝", () => {
  const item = generateThemeRegistryItemFromStyles("schema-test", styles);
  const { cssVars: _cssVars, ...withoutCssVars } = item as Record<string, unknown>;
  assert.equal(registryItemSchema.safeParse(withoutCssVars).success, false);

  const badValue = {
    ...item,
    cssVars: { ...(item as { cssVars: object }).cssVars, light: { spacing: 4 } },
  };
  assert.equal(registryItemSchema.safeParse(badValue).success, false);
});

test("空主题不覆盖默认色：输出等于默认主题，而不是空串", async () => {
  const { defaultLightThemeStyles, defaultDarkThemeStyles } = await import("../config/theme");

  const item = generateThemeRegistryItemFromStyles("empty-test", {
    light: {},
    dark: {},
  } as ThemeStyles);
  const light = (item as { cssVars: { light: Record<string, string> } }).cssVars.light;
  const dark = (item as { cssVars: { dark: Record<string, string> } }).cssVars.dark;

  assert.equal(light.background, defaultLightThemeStyles.background);
  assert.equal(dark.background, defaultDarkThemeStyles.background);
  assert.ok(Object.values(light).every((value) => value !== ""));
  assert.ok(Object.values(dark).every((value) => value !== ""));
});
