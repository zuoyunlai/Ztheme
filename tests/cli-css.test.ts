import assert from "node:assert/strict";
import test from "node:test";

import { toCss } from "../cli/css.mjs";

test("导出不再按白名单丢令牌：chart/sidebar/shadow/tracking/spacing 全量落盘", () => {
  const css = toCss("x", {
    cssVars: {
      light: {
        background: "#fff",
        "chart-1": "#111",
        sidebar: "#222",
        "sidebar-foreground": "#333",
        "shadow-sm": "0 1px 2px #000",
        tracking: "0.01em",
        spacing: "0.25rem",
      },
      dark: { background: "#000", "chart-1": "#eee" },
    },
  }, "http://localhost:3001");

  for (const key of ["background", "chart-1", "sidebar", "sidebar-foreground", "shadow-sm", "tracking", "spacing"]) {
    assert.ok(css.includes("--" + key + ":"), "缺少 --" + key + "：\n" + css);
  }
});

test("常见令牌保持原有顺序，其余令牌按名字追加", () => {
  const css = toCss("x", {
    cssVars: { light: { "chart-1": "#111", primary: "#333", background: "#fff" }, dark: {} },
  }, "http://localhost:3001");
  const bg = css.indexOf("--background:");
  const primary = css.indexOf("--primary:");
  const chart = css.indexOf("--chart-1:");
  assert.ok(bg >= 0 && bg < primary && primary < chart, css);
});

test("空字符串与 null 不落盘", () => {
  const css = toCss("x", {
    cssVars: { light: { background: "#fff", primary: "", secondary: null }, dark: {} },
  }, "http://localhost:3001");
  assert.ok(!css.includes("--primary:"));
  assert.ok(!css.includes("--secondary:"));
});

test("注释保留站点来源", () => {
  const css = toCss("modern-minimal", { cssVars: { light: {}, dark: {} } }, "https://example.com");
  assert.ok(css.includes("https://example.com/r/themes/modern-minimal"));
});
