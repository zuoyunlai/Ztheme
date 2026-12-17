import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "@/config/theme";
import { FONT_CSS_ORIGIN, fontCssUrl, fontFaceCss } from "@/lib/fonts-cdn";
import {
  CANONICAL_WEIGHTS,
  FONT_HREF_PREFIXES,
  buildPlanTable,
} from "@/utils/fonts/plan";
import { GENERIC_FAMILY_LIST, firstConcreteFamilyIn } from "@/utils/fonts/stack";
import {
  buildShadowMap,
  collectThemeCssVars,
  formatHslTriplet,
  formatNumber,
  resolveThemeStyles,
  rgbToHsl,
} from "@/utils/theme-apply-core.mjs";

/** 投递方案在服务端拍平一次；内联脚本不能 import，只能吃字面量。 */
const FONT_PLAN_TABLE = buildPlanTable();
const FONT_PLAN_WEIGHTS = [...CANONICAL_WEIGHTS];
const COMMON_KEYS = [...COMMON_STYLES];

/**
 * 把自包含纯函数序列化进内联脚本。
 * 同时兼容生产压缩改名：若函数被重命名为 a，则先定义 `const a = <source>`，
 * 再用原名做别名，函数体内互相引用（压缩后的名字）与脚本体调用（原名）都能解析。
 */
function inlineFunction(name: string, fn: { name: string; toString: () => string }): string {
  const actual = fn.name;
  const source = fn.toString();
  if (!actual || actual === name) return `const ${name} = ${source};`;
  return `const ${actual} = ${source}; const ${name} = ${actual};`;
}

/**
 * 主题初始化脚本。
 *
 * 直接在服务端渲染一次 <script>，而不是 useServerInsertedHTML：
 * App Router 流式渲染下，useServerInsertedHTML 会在每个 RSC 分片边界重复插入
 * 同一个脚本，首屏 HTML 里出现几十份，页面体积和解析时间都被放大。
 * 这里是 server component，脚本随初始 HTML 进 <head>，只执行一次。
 *
 * 与客户端 applyThemeToElement 共用 theme-apply-core.mjs 的变量集合与阴影公式：
 * 通过 Function.prototype.toString 把自包含纯函数源码注入内联脚本，避免两套口径分叉。
 */
export function ThemeScript() {
  const scriptContent = `
    // 流式渲染下这段脚本可能被插入多次，必须有防重入标记：
    // 顶层 const/function 重复执行会抛 "Identifier has already been declared"。
    (function() {
      if (window.__zthemeThemeInit) return;
      window.__zthemeThemeInit = true;

    // ----- SHARED THEME CORE (from utils/theme-apply-core.mjs) -----
    ${inlineFunction("formatNumber", formatNumber)}
    ${inlineFunction("rgbToHsl", rgbToHsl)}
    ${inlineFunction("formatHslTriplet", formatHslTriplet)}
    ${inlineFunction("buildShadowMap", buildShadowMap)}
    ${inlineFunction("resolveThemeStyles", resolveThemeStyles)}
    ${inlineFunction("collectThemeCssVars", collectThemeCssVars)}

    // ----- FONT LOADING UTILITIES -----
    // 与客户端共用同一份投递方案（utils/fonts/plan.ts 在服务端拍平成字面量）。
    const FONT_PLAN = ${JSON.stringify(FONT_PLAN_TABLE)};
    const FONT_WEIGHTS = ${JSON.stringify(FONT_PLAN_WEIGHTS)};
    const FONT_ORIGIN = ${JSON.stringify(FONT_CSS_ORIGIN)};
    const FONT_PREFIX = ${JSON.stringify(FONT_HREF_PREFIXES)};
    const GENERIC_FAMILIES = ${JSON.stringify(GENERIC_FAMILY_LIST)};

    ${inlineFunction("firstConcreteFamilyIn", firstConcreteFamilyIn)}
    ${inlineFunction("fontCssUrl", fontCssUrl)}
    ${inlineFunction("fontFaceCss", fontFaceCss)}

    const fontSystemSet = new Set(FONT_PLAN.system.map((f) => f.toLowerCase()));
    const fontLocalSet = new Set(FONT_PLAN.local.map((f) => f.toLowerCase()));

    // 与 utils/fonts/registry.ts 同一去重键；两处都用 data-font-href，
    // 客户端才能"接管"首屏已经注入的那张，而不是再插一张。
    function injectFontStylesheet(href, key) {
      const links = document.head.querySelectorAll("link[data-font-href]");
      for (let i = 0; i < links.length; i += 1) {
        if (links[i].getAttribute("data-font-href") === key) return;
      }
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.setAttribute("data-font-href", key);
      document.head.appendChild(link);
    }

    function injectFontFace(family, face) {
      const key = FONT_PREFIX.face + family;
      if (document.head.querySelector('style[data-font-face="' + key + '"]')) return;
      const style = document.createElement("style");
      style.setAttribute("data-font-face", key);
      style.textContent = fontFaceCss(family, face);
      document.head.appendChild(style);
    }

    function loadGoogleFont(family) {
      if (!family) return;
      const lower = family.toLowerCase();
      if (fontSystemSet.has(lower)) return;
      if (fontLocalSet.has(lower)) return;
      const cjkHref = FONT_PLAN.cjkCss[family];
      if (cjkHref) {
        injectFontStylesheet(cjkHref, FONT_PREFIX.cjk + family);
        return;
      }
      const cjkFace = FONT_PLAN.cjkFace[family];
      if (cjkFace) {
        injectFontFace(family, cjkFace);
        return;
      }
      injectFontStylesheet(
        fontCssUrl(FONT_ORIGIN, family, FONT_WEIGHTS),
        FONT_PREFIX.google + family
      );
    }

    // ----- THEME INITIALIZATION -----
    (function() {
      const storageKey = "editor-storage";
      const root = document.documentElement;
      const DEFAULT_LIGHT = ${JSON.stringify(defaultLightThemeStyles)};
      const DEFAULT_DARK = ${JSON.stringify(defaultDarkThemeStyles)};
      const COMMON_KEYS = ${JSON.stringify(COMMON_KEYS)};

      let themeState = null;
      try {
        const persistedStateJSON = localStorage.getItem(storageKey);
        if (persistedStateJSON) {
          themeState = JSON.parse(persistedStateJSON)?.state?.themeState;
        }
      } catch (e) {
        console.warn("Theme initialization: Failed to read/parse localStorage:", e);
      }

      // 首访不跟随 OS：SSR 无法知道 OS，跟随会在 hydration 时跳变。
      // 有持久化状态时用持久化值；没有则与 defaultThemeState 一样取 light。
      const mode = themeState?.currentMode === "dark" ? "dark" : "light";
      if (mode === "dark") root.classList.add("dark");
      else root.classList.remove("dark");

      // 与 applyThemeToElement 完全同一份变量集合：common 取 light、颜色取 mode、
      // 阴影派生变量按 mode 合并默认后计算。
      const vars = collectThemeCssVars(
        themeState?.styles,
        mode,
        COMMON_KEYS,
        DEFAULT_LIGHT,
        DEFAULT_DARK
      );
      for (const styleName of Object.keys(vars)) {
        if (!/^[a-z0-9-]+$/.test(styleName)) continue;
        const value = vars[styleName];
        if (typeof value === "string") {
          root.style.setProperty(\`--\${styleName}\`, value);
        }
      }

      // Load Google fonts *immediately*（字体属于 common styles，与 light 同口径）
      try {
        const currentFonts = [vars["font-sans"], vars["font-serif"], vars["font-mono"]];
        for (const fontValue of currentFonts) {
          const fontFamily = firstConcreteFamilyIn(fontValue, GENERIC_FAMILIES);
          if (fontFamily) loadGoogleFont(fontFamily);
        }
      } catch (e) {
        console.warn("Theme Script initialization: Failed to load Google fonts:", e);
      }
    })();
    })();
  `;

  return (
    <script
      id="ztheme-theme-init"
      dangerouslySetInnerHTML={{ __html: scriptContent }}
      suppressHydrationWarning
    />
  );
}
