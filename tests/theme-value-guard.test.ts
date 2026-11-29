import assert from "node:assert/strict";
import test from "node:test";

import { defaultThemeState } from "../config/theme";
import { defaultPresets } from "../utils/theme-presets";
import { ValidationError } from "../types/errors";
import type { ThemeStyles } from "../types/theme";
import {
  assertThemeValuesSafe,
  findUnsafeThemeValues,
  isSafeBrandId,
  sanitizeThemeValues,
  themeValueIssue,
} from "../utils/theme-value-guard";

test("正常的主题值通过校验", () => {
  assert.equal(themeValueIssue("radius", "0.5rem"), null);
  assert.equal(themeValueIssue("radius", "0px"), null);
  assert.equal(themeValueIssue("letter-spacing", "-0.025em"), null);
  assert.equal(themeValueIssue("letter-spacing", "normal"), null);
  assert.equal(themeValueIssue("spacing", "0.25rem"), null);
  assert.equal(themeValueIssue("shadow-opacity", "0.06"), null);
  assert.equal(themeValueIssue("shadow-opacity", "1.0"), null);
  assert.equal(themeValueIssue("shadow-color", "hsl(0 0% 20% / 0.1)"), null);
  assert.equal(themeValueIssue("font-sans", "Inter, ui-sans-serif, sans-serif"), null);
  assert.equal(themeValueIssue("font-sans", "var(--font-sans), sans-serif"), null);
  assert.equal(themeValueIssue("font-serif", '"Noto Serif SC", serif'), null);
  assert.equal(themeValueIssue("primary", "oklch(0.62 0.19 260)"), null);
});

test("拒绝会逃出声明/规则的 CSS 注入值", () => {
  assert.ok(themeValueIssue("font-sans", "Arial; position: fixed; inset: 0"));
  assert.ok(themeValueIssue("font-sans", 'Inter } from "next/font/google"; import("x")'));
  assert.ok(themeValueIssue("radius", "0.5rem} body{display:none"));
  assert.ok(themeValueIssue("primary", "red; background-image:url(https://evil.example/x)"));
  assert.ok(themeValueIssue("primary", "red\\7d body{display:none}"));
  assert.ok(themeValueIssue("shadow-color", "red;--x:1"));
  assert.ok(themeValueIssue("shadow-opacity", "0.1;position:fixed"));
  assert.ok(themeValueIssue("letter-spacing", "0em;display:none"));
});

test("品牌 id 只接受小写 slug", () => {
  assert.equal(isSafeBrandId("acme"), true);
  assert.equal(isSafeBrandId("acme-dark"), true);
  assert.equal(isSafeBrandId('x"] body{display:none}'), false);
  assert.equal(isSafeBrandId("Acme"), false);
  assert.equal(isSafeBrandId(""), false);
});

test("sanitizeThemeValues 用回退值替换非法项并报告", () => {
  const fallback = defaultThemeState.styles;
  const candidate = structuredClone(fallback) as ThemeStyles;
  candidate.light["font-sans"] = "Arial;position:fixed";
  candidate.light.radius = "0.5rem}body{display:none}";
  candidate.light.primary = "#ff0000;background:url(https://evil.example)";
  candidate.brands = {
    'x"]body{display:none}': { light: { primary: "#ffffff" }, dark: {} },
    acme: { light: { primary: "oklch(0.5 0.1 20)" }, dark: {} },
  };

  const { styles, dropped } = sanitizeThemeValues(candidate, fallback);

  assert.equal(styles.light["font-sans"], fallback.light["font-sans"]);
  assert.equal(styles.light.radius, fallback.light.radius);
  assert.equal(styles.light.primary, fallback.light.primary);
  assert.deepEqual(Object.keys(styles.brands ?? {}), ["acme"]);
  assert.ok(dropped.length >= 4);
});

test("内置预设全部通过写入门槛（避免保存预设时被误杀）", () => {
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    assert.deepEqual(
      findUnsafeThemeValues(preset.styles as unknown as ThemeStyles),
      [],
      slug
    );
  }
});

test("assertThemeValuesSafe 对非法值抛 ValidationError", () => {
  const styles = structuredClone(defaultThemeState.styles) as ThemeStyles;
  styles.light["font-sans"] = "Arial;position:fixed";

  assert.ok(findUnsafeThemeValues(styles).length > 0);
  assert.throws(() => assertThemeValuesSafe(styles), (error) => error instanceof ValidationError);
  assert.doesNotThrow(() => assertThemeValuesSafe(defaultThemeState.styles));
});
