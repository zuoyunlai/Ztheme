import assert from "node:assert/strict";
import test from "node:test";

import { defaultDarkThemeStyles, defaultLightThemeStyles } from "@/config/theme";
import type { ThemeStyles } from "@/types/theme";
import { buildFlatTokenDocument, FLAT_TOKEN_COMMENT } from "@/utils/export/flat-token";

const stylesOf = (extra: Partial<Record<"light" | "dark", Record<string, string>>> = {}) =>
  ({
    light: { ...defaultLightThemeStyles, ...extra.light },
    dark: { ...defaultDarkThemeStyles, ...extra.dark },
  }) as unknown as ThemeStyles;

test("扁平令牌文档：元数据 + 亮暗两张平表，键名无连字符", () => {
  const doc = buildFlatTokenDocument({ name: "Modern Minimal", styles: stylesOf() });

  assert.equal(doc.$comment, FLAT_TOKEN_COMMENT);
  assert.equal(doc.name, "Modern Minimal");
  assert.equal(doc.slug, "modern-minimal");
  assert.equal(typeof doc.dark_theme, "boolean");
  assert.equal(doc.brands, undefined, "没有品牌集时不应出现 brands 键");

  for (const mode of [doc.light, doc.dark]) {
    assert.equal(Object.keys(mode).some((key) => key.includes("-")), false);
    assert.match(mode.primary_hex!, /^#[0-9a-f]{6}$/);
    assert.equal(typeof mode.primary_foreground, "string");
  }
});

test("品牌集按 id 分组，只带 light/dark 两张表", () => {
  const doc = buildFlatTokenDocument({
    name: "Brandable",
    styles: { ...stylesOf(), brands: { acme: { light: { primary: "#ff0000" }, dark: {} } } } as unknown as ThemeStyles,
  });

  assert.equal(doc.brands?.acme!.light.primary, "#ff0000");
  assert.equal(doc.brands?.acme.light.primary_hex, "#ff0000");
  assert.equal(doc.light.primary_hex === "#ff0000", false, "品牌覆盖不应污染默认集");
});

test("暗色底色决定 dark_theme", () => {
  const dark = buildFlatTokenDocument({ name: "d", styles: stylesOf() });
  const light = buildFlatTokenDocument({
    name: "l",
    styles: stylesOf({ dark: { background: "#ffffff" } }),
  });

  assert.equal(dark.dark_theme, true);
  assert.equal(light.dark_theme, false);
});
