import { defaultDarkThemeStyles, defaultLightThemeStyles } from "@/config/theme";
import { FONT_CSS_ORIGIN } from "@/lib/fonts-cdn";
import { CANONICAL_WEIGHTS, buildPlanTable } from "@/utils/fonts/plan";

/** 投递方案在服务端拍平一次；内联脚本不能 import，只能吃字面量。 */
const FONT_PLAN_TABLE = buildPlanTable();
const FONT_PLAN_WEIGHTS = [...CANONICAL_WEIGHTS];

/**
 * 主题初始化脚本。
 *
 * 直接在服务端渲染一次 <script>，而不是 useServerInsertedHTML：
 * App Router 流式渲染下，useServerInsertedHTML 会在每个 RSC 分片边界重复插入
 * 同一个 7KB 脚本，首屏 HTML 里出现几十份，页面体积和解析时间都被放大。
 * 这里是 server component，脚本随初始 HTML 进 <head>，只执行一次。
 */
export function ThemeScript() {
  const scriptContent = `
    // 流式渲染下这段脚本可能被插入多次，必须有防重入标记：
    // 顶层 const/function 重复执行会抛 "Identifier has already been declared"。
    (function() {
      if (window.__zthemeThemeInit) return;
      window.__zthemeThemeInit = true;

    // ----- FONT LOADING UTILITIES -----
    // 与客户端共用同一份投递方案（utils/fonts/plan.ts 在服务端拍平成字面量）。
    // 少了这张表，内联脚本会把已自托管的家族又推回 Google CDN，并给系统字体
    // （Georgia、Courier New 这类 Google 上没有的）打必然失败的请求。
    const FONT_PLAN = ${JSON.stringify(FONT_PLAN_TABLE)};
    const FONT_WEIGHTS = ${JSON.stringify(FONT_PLAN_WEIGHTS)};
    const FONT_ORIGIN = ${JSON.stringify(FONT_CSS_ORIGIN)};

    function extractFontFamily(fontFamilyValue) {
      if (!fontFamilyValue) return null;
      const firstFont = fontFamilyValue.split(",")[0].trim();
      const cleanFont = firstFont.replace(/['"]/g, "");
      const systemFonts = [
        "ui-sans-serif", "ui-serif", "ui-monospace", "system-ui",
        "sans-serif", "serif", "monospace", "cursive", "fantasy"
      ];
      if (systemFonts.includes(cleanFont.toLowerCase())) {
        return null;
      }
      return cleanFont;
    }

    function buildFontCssUrl(family) {
      return FONT_ORIGIN + "/css2?family=" + encodeURIComponent(family) +
        ":wght@" + FONT_WEIGHTS.join(";") + "&display=swap";
    }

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

    function loadGoogleFont(family) {
      if (!family) return;
      if (FONT_PLAN.system.indexOf(family) >= 0) return;
      if (FONT_PLAN.local.indexOf(family) >= 0) return;
      const cjkHref = FONT_PLAN.cjkCss[family];
      if (cjkHref) {
        injectFontStylesheet(cjkHref, "cjk:" + family);
        return;
      }
      injectFontStylesheet(buildFontCssUrl(family), "google:" + family);
    }

    // ----- THEME INITIALIZATION -----
    (function() {
      const storageKey = "editor-storage";
      const root = document.documentElement;
      const defaultLightStyles = ${JSON.stringify(defaultLightThemeStyles)};
      const defaultDarkStyles = ${JSON.stringify(defaultDarkThemeStyles)};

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
      const mode = themeState?.currentMode ?? "light";
      if (mode === "dark") root.classList.add("dark");
      else root.classList.remove("dark");

      const activeStyles =
        mode === "dark"
          ? themeState?.styles?.dark || defaultDarkStyles
          : themeState?.styles?.light || defaultLightStyles;

      const stylesToApply = Object.keys(defaultLightStyles);

      // Apply Theme Styles properties
      for (const styleName of stylesToApply) {
        const value = activeStyles[styleName];
        if (value !== undefined) {
          root.style.setProperty(\`--\${styleName}\`, value);
        }
      }

      // Load Google fonts *immediately*
      try {
        if (activeStyles) {
          const currentFonts = {
            sans: activeStyles["font-sans"],
            serif: activeStyles["font-serif"],
            mono: activeStyles["font-mono"],
          };

          Object.entries(currentFonts).forEach(([_type, fontValue]) => {
            const fontFamily = extractFontFamily(fontValue);
            if (fontFamily) {
              loadGoogleFont(fontFamily);
            }
          });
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
