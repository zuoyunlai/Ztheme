import assert from "node:assert/strict";
import test from "node:test";

import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "../config/theme";
import type { ThemeEditorState } from "../types/editor";
import { themeToDtcg } from "../utils/dtcg-export";
import { buildThemeTokenView } from "../utils/export/token-view";
import { generateV0GlobalsCss } from "../utils/registry/v0";
import { generateThemeRegistryItemFromStyles } from "../utils/registry/themes";
import { collectThemeCssVars } from "../utils/theme-apply-core.mjs";
import { generateThemeCode } from "../utils/theme-style-generator";
import { themeValueIssue } from "../utils/theme-value-guard";
import { isColorToken } from "../utils/token-kinds";

const stateWith = (width: string): ThemeEditorState =>
  ({
    preset: "modern-minimal",
    currentMode: "light",
    styles: {
      light: { ...defaultLightThemeStyles, "border-width": width },
      dark: { ...defaultDarkThemeStyles, "border-width": width },
    },
    hslAdjustments: { hueShift: 0, saturationScale: 1, lightnessScale: 1 },
  }) as unknown as ThemeEditorState;

test("默认亮暗主题都带 border-width: 1px，且属于 COMMON_STYLES", () => {
  assert.equal(defaultLightThemeStyles["border-width"], "1px");
  assert.equal(defaultDarkThemeStyles["border-width"], "1px");
  assert.ok((COMMON_STYLES as readonly string[]).includes("border-width"));
});

test("collectThemeCssVars：公共 border-width 从 light 取，亮暗模式一致", () => {
  const defaults = collectThemeCssVars(
    undefined,
    "light",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.equal(defaults["border-width"], "1px");

  const custom = collectThemeCssVars(
    stateWith("3px").styles,
    "dark",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.equal(custom["border-width"], "3px");

  // 旧主题（没有 border-width 键）回落到默认 1px
  const legacy = collectThemeCssVars(
    { light: { primary: "#ff0000" }, dark: {} },
    "light",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.equal(legacy["border-width"], "1px");
});

test("写入门槛：合法长度通过，负值与注入被拒绝", () => {
  assert.equal(themeValueIssue("border-width", "0px"), null);
  assert.equal(themeValueIssue("border-width", "3px"), null);
  assert.equal(themeValueIssue("border-width", "0.25rem"), null);
  assert.notEqual(themeValueIssue("border-width", "-1px"), null);
  assert.notEqual(themeValueIssue("border-width", "3px; color: red"), null);
  assert.notEqual(themeValueIssue("border-width", ""), null);
});

test("border-width 归类为非颜色令牌，border 颜色仍为颜色令牌", () => {
  assert.equal(isColorToken("border-width"), false);
  assert.equal(isColorToken("border"), true);
});

test("CSS / v0 / registry / DTCG / token-view 都输出 border-width", () => {
  const state = stateWith("3px");

  const css = generateThemeCode(state, "hsl", "4");
  assert.match(css, /--border-width: 3px;/);
  // P3：Tailwind v4 @theme inline 的圆角刻度与站点 globals.css / v0 对齐，并附上便捷 utility
  assert.match(css, /--radius-xs: calc\(var\(--radius\) - 6px\);/);
  assert.match(css, /--radius-2xl: calc\(var\(--radius\) \+ 8px\);/);
  assert.match(css, /--radius-3xl: calc\(var\(--radius\) \+ 12px\);/);
  assert.match(css, /--radius-4xl: calc\(var\(--radius\) \+ 16px\);/);
  assert.match(css, /@utility border-theme \{\s*border-width: var\(--border-width\);\s*\}/);
  // 公共令牌只在 :root 写一次（不在 .dark 复写，避免跟随模式切换失效）
  assert.equal((css.match(/--border-width: 3px;/g) ?? []).length, 1);

  const v0 = generateV0GlobalsCss(state.styles);
  assert.match(v0, /--border-width: 3px;/);
  assert.match(v0, /--radius-xs: calc\(var\(--radius\) - 6px\);/);

  const item = generateThemeRegistryItemFromStyles("bw-test", state.styles) as {
    cssVars: { theme: Record<string, string> };
  };
  assert.equal(item.cssVars.theme["border-width"], "3px");

  const dtcg = themeToDtcg({
    name: "bw",
    light: state.styles.light,
    dark: state.styles.dark,
  });
  assert.deepEqual(dtcg["border-width"], { $type: "dimension", $value: "3px" });

  const view = buildThemeTokenView({ name: "bw", styles: state.styles });
  assert.equal(view.light.values.border_width, "3px");
});
