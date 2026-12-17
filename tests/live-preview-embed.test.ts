import assert from "node:assert/strict";
import test from "node:test";

import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "../config/theme";
import { buildLivePreviewScript } from "../scripts/gen-live-preview";
import { collectThemeCssVars, buildShadowMap } from "../utils/theme-apply-core.mjs";

type FakeNode = {
  id?: string;
  rel?: string;
  href?: string;
  textContent?: string;
  attributes: Record<string, string>;
  style: {
    props: Record<string, string>;
    setProperty: (key: string, value: string) => void;
  };
  classList: {
    toggle: (name: string, force?: boolean) => void;
    contains: (name: string) => boolean;
  };
  setAttribute: (key: string, value: string) => void;
  getAttribute: (key: string) => string | null;
  appendChild: (child: FakeNode) => FakeNode;
  ownerDocument?: unknown;
};

function makeNode(doc: unknown): FakeNode {
  const props: Record<string, string> = {};
  const attrs: Record<string, string> = {};
  const classes = new Set<string>();
  return {
    attributes: attrs,
    style: {
      props,
      setProperty: (key, value) => {
        props[key] = value;
      },
    },
    classList: {
      toggle: (name, force) => {
        if (force === undefined ? !classes.has(name) : force) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(key, value) {
      attrs[key] = value;
    },
    getAttribute(key) {
      return attrs[key] ?? null;
    },
    appendChild(child) {
      return child;
    },
    ownerDocument: doc,
  };
}

function setupEmbed() {
  const messages: Array<{ message: unknown; origin: string }> = [];
  const listeners: Array<(event: unknown) => void> = [];
  const parentWindow = {
    postMessage: (message: unknown, origin: string) => {
      messages.push({ message, origin });
    },
  };
  const root = makeNode(undefined);
  const headChildren: FakeNode[] = [];
  const head = {
    querySelectorAll: (sel: string) => {
      if (sel.includes("data-font-href")) {
        return headChildren.filter((n) => n.getAttribute("data-font-href") !== null);
      }
      return [];
    },
    querySelector: (sel: string) => {
      const m = sel.match(/^style\[data-font-face="(.+)"\]$/);
      if (!m) return null;
      return headChildren.find((n) => n.getAttribute("data-font-face") === m[1]) ?? null;
    },
    appendChild: (node: FakeNode) => {
      headChildren.push(node);
      return node;
    },
  };
  const document = {
    documentElement: root,
    head,
    currentScript: { src: "https://ztheme.test/live-preview.min.js" },
    createElement: () => makeNode(document),
    getElementById: (id: string) => headChildren.find((n) => n.id === id) ?? null,
  };
  root.ownerDocument = document;
  const window = {
    parent: parentWindow,
    location: { href: "https://third-party.test/page" },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      if (type === "message") listeners.push(fn);
    },
    removeEventListener: () => {},
  };
  const history = {
    pushState: () => {},
    replaceState: () => {},
  };
  const getComputedStyle = () => ({
    getPropertyValue: (name: string) => {
      const required = [
        "--radius",
        "--background",
        "--foreground",
        "--card",
        "--card-foreground",
        "--popover",
        "--popover-foreground",
        "--primary",
        "--primary-foreground",
        "--secondary",
        "--secondary-foreground",
        "--muted",
        "--muted-foreground",
        "--accent",
        "--accent-foreground",
        "--destructive",
        "--border",
        "--input",
        "--ring",
      ];
      return required.includes(name) ? "ok" : "";
    },
  });

  const script = buildLivePreviewScript();
  assert.equal(script.includes("__name("), false, "生成脚本不应包含转译辅助引用");
  const run = new Function(
    "window",
    "document",
    "history",
    "getComputedStyle",
    "console",
    script
  );
  run(window, document, history, getComputedStyle, console);

  const sendFromParent = (origin: string, data: unknown) => {
    for (const listener of listeners) {
      listener({ source: parentWindow, origin, data });
    }
  };
  return { root, headChildren, messages, sendFromParent };
}

test("live-preview 与主站同口径应用主题（common/颜色/阴影/字体）", () => {
  const { root, headChildren, messages, sendFromParent } = setupEmbed();

  const themeState = {
    currentMode: "dark",
    styles: {
      light: {
        radius: "1.25rem",
        "font-sans": "system-ui, 'Abril Fatface', sans-serif",
        "font-serif": "Inter, serif",
        "font-mono": "monospace",
        primary: "oklch(0.55 0.2 250)",
        "shadow-color": "hsl(220 20% 10%)",
      },
      dark: {
        radius: "0.25rem",
        primary: "oklch(0.7 0.15 200)",
        background: "oklch(0.12 0 0)",
      },
    },
  };

  sendFromParent("https://ztheme.test", {
    type: "ZTHEME_THEME_UPDATE",
    payload: { themeState },
  });

  const expected = collectThemeCssVars(
    themeState.styles,
    "dark",
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(root.style.props[`--${key}`], value, `--${key}`);
  }
  assert.equal(root.style.props["--radius"], "1.25rem");
  assert.equal(root.style.props["--primary"], "oklch(0.7 0.15 200)");
  assert.equal(root.classList.contains("dark"), true);

  // 阴影类覆盖使用与主站相同的 hsl 公式（不再是 color-mix）
  const shadowStyle = headChildren.find((n) => n.id === "ztheme-shadow-overrides");
  assert.ok(shadowStyle?.textContent);
  const mergedModeStyles = {
    ...defaultDarkThemeStyles,
    ...themeState.styles.dark,
  };
  const shadowMap = buildShadowMap(mergedModeStyles);
  assert.ok(shadowStyle.textContent.includes(`.shadow-sm { box-shadow: ${shadowMap["shadow-sm"]} !important; }`));
  assert.equal(shadowStyle.textContent.includes("color-mix"), false);

  // 字体：跳过前导 generic 取 Abril Fatface；走共享镜像域名；Inter 自托管走脚本源
  const links = headChildren.filter((n) => n.getAttribute("data-font-href") !== null);
  const googleLink = links.find((n) =>
    (n.href ?? "").includes("Abril%20Fatface")
  );
  assert.ok(googleLink);
  assert.ok((googleLink.href ?? "").startsWith("https://fonts.googleapis.cn/css2?family=Abril%20Fatface"));
  const localLink = links.find((n) => n.href === "https://ztheme.test/fonts/local-fonts.css");
  assert.ok(localLink, "自托管字体应注入脚本源下的 local-fonts.css");

  // 回信只发给已校验的父窗口 origin；握手消息可以用 "*"
  const pongs = messages.filter(
    (m) => (m.message as { type?: string }).type === "ZTHEME_THEME_APPLIED"
  );
  assert.ok(pongs.length > 0);
  assert.ok(pongs.every((m) => m.origin === "https://ztheme.test"));
  const loaded = messages.filter(
    (m) => (m.message as { type?: string }).type === "ZTHEME_EMBED_LOADED"
  );
  assert.equal(loaded[0]?.origin, "*");
});

test("live-preview 拒绝非白名单 origin 的主题更新", () => {
  const { root, sendFromParent, messages } = setupEmbed();
  sendFromParent("https://evil.example", {
    type: "ZTHEME_THEME_UPDATE",
    payload: {
      themeState: {
        currentMode: "light",
        styles: { light: { primary: "red" }, dark: {} },
      },
    },
  });
  assert.equal(root.style.props["--primary"], undefined);
  assert.ok(
    messages.some((m) => (m.message as { type?: string }).type === "ZTHEME_EMBED_ERROR")
  );
});
