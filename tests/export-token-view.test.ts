import assert from "node:assert/strict";
import test from "node:test";

import { ThemeStyles } from "@/types/theme";
import {
  buildThemeTokenView,
  remOf,
  slugOf,
  snakeKey,
} from "@/utils/export/token-view";

const stylesOf = (overrides: Partial<Record<"light" | "dark", Record<string, string>>> = {}) =>
  ({
    light: {
      background: "#ffffff",
      foreground: "#111111",
      primary: "#3b82f6",
      "primary-foreground": "#ffffff",
      radius: "0.625rem",
      "font-sans": "Inter, sans-serif",
      "shadow-offset-x": "0rem",
      "letter-spacing": "0em",
      ...overrides.light,
    },
    dark: {
      background: "#171717",
      foreground: "#e5e5e5",
      primary: "#3b82f6",
      "primary-foreground": "#ffffff",
      radius: "0.625rem",
      "font-sans": "Inter, sans-serif",
      "shadow-offset-x": "0rem",
      "letter-spacing": "0em",
      ...overrides.dark,
    },
  }) as unknown as ThemeStyles;

test("连字符键拍平成下划线键（对应 iTerm2 把空格换成下划线）", () => {
  assert.equal(snakeKey("primary-foreground"), "primary_foreground");
  assert.equal(snakeKey("chart-1"), "chart_1");
  assert.equal(snakeKey("radius"), "radius");
});

test("颜色值同时提供原值与四种投影，模板可直接插值", () => {
  const view = buildThemeTokenView({ name: "Modern Minimal", styles: stylesOf() });

  assert.equal(view.light.values.primary, "#3b82f6");
  assert.equal(view.light.values.primary_hex, "#3b82f6");
  assert.equal(view.light.values.primary_rgb, "rgb(59, 130, 246)");
  assert.match(view.light.values.primary_oklch!, /^oklch\(/);
  assert.equal(view.light.colors.primary!.raw, "#3b82f6");
});

test("hsl 写法也能投影出 hex（编辑器里存的是裸分量）", () => {
  const view = buildThemeTokenView({
    name: "Black",
    styles: stylesOf({ light: { background: "0 0% 100%" } }),
  });

  assert.equal(view.light.colors.background!.hex, "#ffffff");
});

test("无彩色的 oklch 不会给出失真的 hsl 投影（hue/饱和度）", () => {
  // culori 直接转 `oklch(1 0 0)` 会得到 "300 50% 100.0000%"：色值等价但语义误导
  const view = buildThemeTokenView({
    name: "White",
    styles: stylesOf({ light: { background: "oklch(1 0 0)" } }),
  });

  assert.equal(view.light.values.background_hex, "#ffffff");
  assert.equal(view.light.values.background_hsl, "0 0% 100%");
  assert.equal(view.light.values.background_oklch, "oklch(1 0 0)");
});

test("圆角统一成 rem，供模板直接使用", () => {
  assert.equal(remOf("0.625rem"), "0.625rem");
  assert.equal(remOf("10px"), "0.625rem");
  assert.equal(remOf("8"), "8rem");
  assert.equal(remOf(""), "");
  const view = buildThemeTokenView({ name: "x", styles: stylesOf() });
  assert.equal(view.light.values.radius_rem, "0.625rem");
});

test("isDark 按暗色底色亮度判定，无法判定时按亮色处理", () => {
  const dark = buildThemeTokenView({ name: "x", styles: stylesOf() });
  assert.equal(dark.isDark, true);

  const light = buildThemeTokenView({
    name: "y",
    styles: stylesOf({ dark: { background: "#ffffff" } }),
  });
  assert.equal(light.isDark, false);

  const unknown = buildThemeTokenView({
    name: "z",
    styles: stylesOf({ dark: { background: "not-a-color" } }),
  });
  assert.equal(unknown.isDark, false);
});

test("无法解析的颜色不伪造投影，且不抛错", () => {
  const view = buildThemeTokenView({
    name: "bad",
    styles: stylesOf({ light: { primary: "not-a-color" } }),
  });

  assert.equal(view.light.colors.primary!.hex, "not-a-color");
  assert.equal(view.light.values.primary_hex, "not-a-color");
});

test("非颜色令牌也进扁平表，缺失的可选令牌不出现", () => {
  const view = buildThemeTokenView({ name: "x", styles: stylesOf() });

  assert.equal(view.light.values.font_sans, "Inter, sans-serif");
  assert.equal(view.light.values.shadow_offset_x, "0rem");
  assert.equal(view.light.values.letter_spacing, "0em");
  assert.equal("spacing" in view.light.values, false);
});

test("品牌集只覆盖给定键，其余回落到默认集，且不污染主视图", () => {
  const base = stylesOf();
  const styles = {
    ...base,
    brands: {
      acme: { light: { primary: "#ff0000" }, dark: { background: "#000000" } },
    },
  } as unknown as ThemeStyles;

  const view = buildThemeTokenView({ name: "Brandable", styles });

  assert.equal(view.brands.acme!.light.values.primary, "#ff0000");
  assert.equal(view.brands.acme!.light.values.background, "#ffffff");
  assert.equal(view.brands.acme!.dark.values.background, "#000000");
  assert.equal(view.brands.acme!.dark.values.foreground, "#e5e5e5");
  assert.equal(view.light.values.primary, "#3b82f6");
});

test("slug 与展示名解耦：空格和符号折成连字符，中文名不产生空串", () => {
  assert.equal(slugOf("Modern Minimal"), "modern-minimal");
  assert.equal(slugOf("  Neo  Brutalism!! "), "neo-brutalism");
  assert.equal(slugOf("莫兰迪"), "");
});
