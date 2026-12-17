import assert from "node:assert/strict";
import test from "node:test";

import { ThemeScript } from "../components/theme-script";
import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "../config/theme";
import { applyThemeToElement } from "../utils/apply-theme";
import { collectThemeCssVars } from "../utils/theme-apply-core.mjs";
import type { ThemeEditorState } from "../types/editor";

type FakeElement = {
  className: string;
  classes: Set<string>;
  classList: { add: (c: string) => void; remove: (c: string) => void };
  style: {
    props: Record<string, string>;
    setProperty: (key: string, value: string) => void;
  };
  attributes: Record<string, string>;
  setAttribute: (key: string, value: string) => void;
  appendChild: (child: unknown) => void;
  textContent?: string;
  rel?: string;
  href?: string;
};

function fakeRoot(): FakeElement {
  const classes = new Set<string>();
  const props: Record<string, string> = {};
  return {
    className: "",
    classes,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
    style: {
      props,
      setProperty: (key, value) => {
        props[key] = value;
      },
    },
    attributes: {},
    setAttribute(key, value) {
      this.attributes[key] = value;
    },
    appendChild() {},
  };
}

function runThemeScript(persisted: unknown) {
  const el = ThemeScript() as { props: { dangerouslySetInnerHTML: { __html: string } } };
  const html = el.props.dangerouslySetInnerHTML.__html;
  const root = fakeRoot();
  const headChildren: FakeElement[] = [];
  const head = {
    querySelectorAll: () => headChildren.filter((n) => "rel" in n),
    querySelector: (sel: string) => {
      const m = sel.match(/^style\[data-font-face="(.+)"\]$/);
      if (!m) return null;
      return headChildren.find((n) => n.attributes["data-font-face"] === m[1]) ?? null;
    },
    appendChild: (node: FakeElement) => {
      headChildren.push(node);
      return node;
    },
  };
  const document = {
    documentElement: root,
    head,
    createElement: () => fakeRoot(),
  };
  const window = {};
  const localStorage = {
    getItem: (key: string) =>
      key === "editor-storage" && persisted
        ? JSON.stringify({ state: { themeState: persisted } })
        : null,
  };
  const fn = new Function("window", "document", "localStorage", html);
  fn(window, document, localStorage);
  return { root, headChildren };
}

test("ThemeScript 写入的变量与 collectThemeCssVars 完全一致（含 --shadow-*）", () => {
  const { root } = runThemeScript(undefined);
  const expected = collectThemeCssVars(
    undefined,
    "light",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.deepEqual(root.style.props, Object.fromEntries(
    Object.entries(expected).map(([k, v]) => [`--${k}`, v])
  ));
  assert.equal(root.style.props["--shadow-2xs"], expected["shadow-2xs"]);
  assert.ok(root.style.props["--shadow-2xs"]?.includes("hsl(0 0% 0% /"));
});

test("ThemeScript 暗色：common 取 light、颜色取 dark、字体从 light 提取", () => {
  const persisted = {
    currentMode: "dark",
    styles: {
      light: { radius: "1.25rem", "font-sans": "system-ui, 'Abril Fatface', sans-serif" },
      dark: { background: "oklch(0.1 0 0)", radius: "0.25rem" },
    },
  };
  const { root, headChildren } = runThemeScript(persisted);
  const expected = collectThemeCssVars(
    persisted.styles,
    "dark",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.equal(root.style.props["--radius"], "1.25rem");
  assert.equal(root.style.props["--background"], "oklch(0.1 0 0)");
  assert.equal(root.style.props["--shadow-sm"], expected["shadow-sm"]);
  assert.equal(root.classes.has("dark"), true);
  const link = headChildren.find((n) => n.rel === "stylesheet");
  assert.ok(link, "应为首屏字体注入 stylesheet");
  assert.equal(
    link.href,
    "https://fonts.googleapis.cn/css2?family=Abril%20Fatface:wght@400;500;600;700&display=swap"
  );
});

test("applyThemeToElement 与首屏同口径：写原始颜色值并包含阴影变量", () => {
  const root = fakeRoot();
  const state = {
    currentMode: "dark",
    styles: {
      light: { radius: "1rem", "font-sans": "Inter, sans-serif" },
      dark: { primary: "oklch(0.6 0.2 145)" },
    },
  } as unknown as ThemeEditorState;
  applyThemeToElement(state, root as unknown as HTMLElement);
  const expected = collectThemeCssVars(
    state.styles,
    "dark",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  assert.equal(root.style.props["--primary"], "oklch(0.6 0.2 145)");
  assert.equal(root.style.props["--radius"], "1rem");
  assert.equal(root.style.props["--shadow-2xs"], expected["shadow-2xs"]);
});
