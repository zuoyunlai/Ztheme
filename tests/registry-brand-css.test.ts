import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import { brandRegistryCss } from "../utils/registry/brand-css";
import { defaultPresets } from "../utils/theme-presets";

const styles = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"]!.styles;

test("品牌集转成 registry css 选择器（浅色 + 深色）", () => {
  const css = brandRegistryCss(
    {
      acme: { light: { primary: "#112233", radius: "1rem" }, dark: { primary: "#445566" } },
    } as never,
    (value: string) => value
  );
  assert.ok(css['[data-brand="acme"]']);
  assert.equal(css['[data-brand="acme"]']!["--primary"], "#112233");
  assert.equal("--radius" in css['[data-brand="acme"]']!, false);
  assert.equal(css['[data-brand="acme"].dark']!["--primary"], "#445566");
});

test("没有品牌集时不产出任何选择器", () => {
  assert.deepEqual(
    brandRegistryCss(undefined, (v: string) => v),
    {}
  );
});

test("registry item 的 css 里带上了品牌块", async () => {
  const { generateThemeRegistryItemFromStyles } = await import("../utils/registry/themes");
  const withBrand = {
    ...styles,
    brands: { acme: { light: { primary: "#112233" }, dark: { primary: "#445566" } } },
  } as ThemeStyles;
  const item = generateThemeRegistryItemFromStyles("brand-test", withBrand) as {
    css?: Record<string, unknown>;
  };
  assert.ok(item.css, "registry item 应有 css 字段");
  assert.ok(JSON.stringify(item.css).includes("data-brand"), "css 里应包含 data-brand 选择器");
});
