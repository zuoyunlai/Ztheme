import assert from "node:assert/strict";
import test from "node:test";

import { toCss } from "../cli/css.mjs";
import { parseCssVars } from "../cli/runtime.mjs";

type Vars = { light: Record<string, string>; dark: Record<string, string> };

const parse = (text: string) => parseCssVars(text) as Vars;

/**
 * 旧实现（indexOf 切块 + 逐声明正则）的对照副本。
 * 只用来证明「普通输入上换解析器后输出不变」，不是产品路径。
 */
function legacyParseCssVars(text: string): Vars {
  const blockOf = (selector: string) => {
    const at = text.indexOf(selector);
    if (at < 0) return {};
    const open = text.indexOf("{", at);
    const close = text.indexOf("}", open);
    if (open < 0 || close < 0) return {};
    const vars: Record<string, string> = {};
    for (const decl of text.slice(open + 1, close).split(";")) {
      const m = decl.match(/^\s*--([a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
      const key = m?.[1];
      const value = m?.[2];
      if (key && value) vars[key] = value.replace(/\s+/g, " ").trim();
    }
    return vars;
  };
  return { light: blockOf(":root"), dark: blockOf(".dark") };
}

test("导出不再按白名单丢令牌：chart/sidebar/shadow/tracking/spacing 全量落盘", () => {
  const css = toCss(
    "x",
    {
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
    },
    "http://localhost:3001"
  );

  for (const key of [
    "background",
    "chart-1",
    "sidebar",
    "sidebar-foreground",
    "shadow-sm",
    "tracking",
    "spacing",
  ]) {
    assert.ok(css.includes("--" + key + ":"), "缺少 --" + key + "：\n" + css);
  }
});

test("常见令牌保持原有顺序，其余令牌按名字追加", () => {
  const css = toCss(
    "x",
    {
      cssVars: { light: { "chart-1": "#111", primary: "#333", background: "#fff" }, dark: {} },
    },
    "http://localhost:3001"
  );
  const bg = css.indexOf("--background:");
  const primary = css.indexOf("--primary:");
  const chart = css.indexOf("--chart-1:");
  assert.ok(bg >= 0 && bg < primary && primary < chart, css);
});

test("空字符串与 null 不落盘", () => {
  const css = toCss(
    "x",
    {
      cssVars: { light: { background: "#fff", primary: "", secondary: null }, dark: {} },
    },
    "http://localhost:3001"
  );
  assert.ok(!css.includes("--primary:"));
  assert.ok(!css.includes("--secondary:"));
});

test("注释保留站点来源", () => {
  const css = toCss("modern-minimal", { cssVars: { light: {}, dark: {} } }, "https://example.com");
  assert.ok(css.includes("https://example.com/r/themes/modern-minimal"));
});

test("普通输入上 postcss 解析与旧实现逐字一致", () => {
  const samples = [
    ":root {\n  --background: #fff;\n  --radius: 0.5rem;\n}\n.dark {\n  --background: #000;\n  --radius: 0.5rem;\n}",
    // 末行缺分号
    ":root {\n  --background: #fff;\n  --primary: #111111\n}",
    // 多行值与多余空白
    ":root {\n  --shadow-sm:  0 1px\n    2px   #000 ;\n}",
    // 引号与逗号
    ':root {\n  --font-sans: Inter, "PingFang SC", sans-serif;\n}',
    // 只有一套、甚至一套都没有
    ":root {\n  --background: #fff;\n}",
    "body {\n  color: red;\n}",
  ];
  for (const css of samples) assert.deepEqual(parse(css), legacyParseCssVars(css), css);
});

test("注释里的花括号与 :root / .dark 不参与取值", () => {
  const vars = parse(
    [
      "/* :root { --fake-light: red; } */",
      "/* .dark { --fake-dark: blue; } */",
      ":root { --background: #fff; }",
      ".dark { --background: #000; }",
    ].join("\n")
  );
  assert.deepEqual(vars.light, { background: "#fff" });
  assert.deepEqual(vars.dark, { background: "#000" });
});

test("同名选择器出现多次时按源码顺序合并，后者覆盖前者", () => {
  const vars = parse(
    [":root { --background: #fff; --radius: 1rem; }", ":root { --background: #eee; }"].join("\n")
  );
  assert.deepEqual(vars.light, { background: "#eee", radius: "1rem" });
});

test("值里含 } 不再截断后面的声明", () => {
  const vars = parse(':root { --icon: "}"; --background: #fff; }');
  assert.equal(vars.light.icon, '"}"');
  assert.equal(vars.light.background, "#fff");
});

test("值里含分号（data URI）不再被截断", () => {
  const vars = parse(
    ':root { --icon: url("data:image/svg+xml;base64,AA=="); --background: #fff; }'
  );
  assert.equal(vars.light.icon, 'url("data:image/svg+xml;base64,AA==")');
  assert.equal(vars.light.background, "#fff");
});

test(":root / .dark 在 @layer 与 @media 内也能取到", () => {
  const vars = parse(
    [
      "@layer base {",
      "  :root { --background: #fff; }",
      "}",
      "@media (prefers-color-scheme: dark) {",
      "  .dark { --background: #000; }",
      "}",
    ].join("\n")
  );
  assert.deepEqual(vars.light, { background: "#fff" });
  assert.deepEqual(vars.dark, { background: "#000" });
});

test("html.dark 认作暗色，.dark .card 不当作主题块", () => {
  const vars = parse(
    ["html.dark { --background: #000; }", ".dark .card { --card: #111; }"].join("\n")
  );
  assert.deepEqual(vars.dark, { background: "#000" });
});

test("语法错误不抛异常，按没有变量处理", () => {
  assert.deepEqual(parse(":root { --background: #fff; "), { light: {}, dark: {} });
});
