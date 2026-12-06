import { defaultDarkThemeStyles, defaultLightThemeStyles } from "@/config/theme";
import { FONT_CSS_ORIGIN } from "@/lib/fonts-cdn";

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
    const DEFAULT_FONT_WEIGHTS = ["400"];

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

    function buildFontCssUrl(family, weights) {
      weights = weights || DEFAULT_FONT_WEIGHTS;
      const encodedFamily = encodeURIComponent(family);
      const weightsParam = weights.join(";"); 
      return \`${FONT_CSS_ORIGIN}/css2?family=\${encodedFamily}:wght@\${weightsParam}&display=swap\`;
    }

    function loadGoogleFont(family, weights) {
      weights = weights || DEFAULT_FONT_WEIGHTS;
      const href = buildFontCssUrl(family, weights);
      const existing = document.querySelector(\`link[href="\${href}"]\`);
      if (existing) return;

      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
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
              loadGoogleFont(fontFamily, DEFAULT_FONT_WEIGHTS);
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
