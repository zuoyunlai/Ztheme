// ----- SHADCN SUPPORT -----
const REQUIRED_SHADCN_VARS = [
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
]

function checkShadcnSupport() {
  const rootStyles = getComputedStyle(document.documentElement);
  const hasSupport = REQUIRED_SHADCN_VARS.every(
    (v) => rootStyles.getPropertyValue(v).trim() !== ""
  );
  return { supported: hasSupport };
};

// ----- FONT LOADING UTILITIES -----
// 权重并集与主站一致（utils/fonts/plan.ts 的 CANONICAL_WEIGHTS）。
const DEFAULT_FONT_WEIGHTS = ["400", "500", "600", "700"];

// 以下三张表与 data/local-fonts.json、lib/cjk-fonts.ts、utils/fonts/plan.ts 同源。
// 嵌入件不能 import，只能吃字面量；改主站清单后必须同步这里——scripts/check-fonts.ts
// 会逐项比对，不同步即红（这条门是因为"第 3 份实现悄悄分叉"已经发生过一次）。
const LOCAL_FAMILIES = ["Inter","JetBrains Mono","Merriweather","Montserrat","Source Serif 4","Fira Code","Lora","DM Sans","Source Code Pro","Space Mono","Libre Baskerville","Outfit","Geist Mono","Open Sans","Geist","Oxanium","Quicksand","Roboto","IBM Plex Mono","Plus Jakarta Sans","Playfair Display","Roboto Mono","Poppins","Ztheme Han","Ztheme Han Serif","Ubuntu Mono","Architects Daughter","Antic"];
const CJK_CSS = {"LXGW WenKai":"https://registry.npmmirror.com/lxgw-wenkai-webfont/1.7.0/files/style.css"};
const SYSTEM_FAMILIES = ["Arial","Cambria","Courier New","Georgia","Helvetica","Menlo","Monaco","SFMono-Regular","Times","Times New Roman","Verdana","PingFang SC","Microsoft YaHei","SimSun","Songti SC","FangSong","KaiTi","STSong"];

// 自托管字体的绝对地址：嵌入件跑在第三方站点，fonts 相对自己的源。
const SCRIPT_ORIGIN = (function () {
  try {
    const src = document.currentScript && document.currentScript.src;
    return src ? new URL(src).origin : "";
  } catch (error) {
    return "";
  }
})();

/** 主题值来自编辑器（可能被恶意主题/AI 注入）：拼进 <style> 文本前必须挡住
 * 能闭合声明或规则的字符，否则宿主站点会被注入任意 CSS。 */
function isSafeCssValue(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 400 &&
    !/[;{}<>\\@]/.test(value) &&
    !/url\s*\(/i.test(value) &&
    !/expression\s*\(/i.test(value) &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function extractFontFamily(fontFamilyValue) {
  if (!fontFamilyValue) return null;
  const firstFont = fontFamilyValue.split(",")[0].trim();
  const cleanFont = firstFont.replace(/['"]/g, "");
  const generic = [
    "ui-sans-serif", "ui-serif", "ui-monospace", "ui-rounded", "system-ui",
    "sans-serif", "serif", "monospace", "cursive", "fantasy", "emoji", "math", "fangsong"
  ];
  if (generic.includes(cleanFont.toLowerCase())) return null;
  return cleanFont;
}

function buildFontCssUrl(family) {
  return "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(family) +
    ":wght@" + DEFAULT_FONT_WEIGHTS.join(";") + "&display=swap";
}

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
  if (SYSTEM_FAMILIES.indexOf(family) >= 0) return;
  if (LOCAL_FAMILIES.indexOf(family) >= 0) {
    // 自托管：直接吃主站那份样式表（带 CORS），跨域 @font-face 的 src 相对样式表自身解析。
    if (SCRIPT_ORIGIN) {
      injectFontStylesheet(SCRIPT_ORIGIN + "/fonts/local-fonts.css", "local");
    }
    return;
  }
  const cjkHref = CJK_CSS[family];
  if (cjkHref) {
    injectFontStylesheet(cjkHref, "cjk:" + family);
    return;
  }
  injectFontStylesheet(buildFontCssUrl(family), "google:" + family);
}

function overrideFontClasses(root, fonts) {
  const doc = root.ownerDocument || document;
  const styleId = "ztheme-font-overrides";
  let styleElement = doc.getElementById(styleId);
  
  // Create style element if it doesn't exist
  if (!styleElement) {
    styleElement = doc.createElement("style");
    styleElement.id = styleId;
    doc.head.appendChild(styleElement);
  }

  // Build CSS rules for font class overrides
  const cssRules = [];
  if (fonts.sans && isSafeCssValue(fonts.sans)) {
    cssRules.push(`.font-sans { font-family: ${fonts.sans} !important; }`);
  }
  if (fonts.serif && isSafeCssValue(fonts.serif)) {
    cssRules.push(`.font-serif { font-family: ${fonts.serif} !important; }`);
  }
  if (fonts.mono && isSafeCssValue(fonts.mono)) {
    cssRules.push(`.font-mono { font-family: ${fonts.mono} !important; }`);
  }

  styleElement.textContent = cssRules.join("\n");
}

function overrideShadowClass(root, themeStyles, mode) {

  const getShadowMap = (themeStyles, mode) => {
    const styles = themeStyles[mode]

    const shadowColor = styles["shadow-color"];
    const offsetX = styles["shadow-offset-x"];
    const offsetY = styles["shadow-offset-y"];
    const blur = styles["shadow-blur"];
    const spread = styles["shadow-spread"];
    const opacity = parseFloat(styles["shadow-opacity"]);
    const color = (opacityMultiplier) =>
      `color-mix(in srgb, ${shadowColor} calc(${opacity * opacityMultiplier} * 100%), transparent)`;

    const secondLayer = (fixedOffsetY, fixedBlur) => {
      // Use the same offsetX as the first layer
      const offsetX2 = offsetX;
      // Use the fixed offsetY specific to the shadow size
      const offsetY2 = fixedOffsetY;
      // Use the fixed blur specific to the shadow size
      const blur2 = fixedBlur;
      // Calculate spread relative to the first layer's spread variable
      const spread2 = (parseFloat(spread?.replace("px", "") ?? "0") - 1).toString() + "px";
      // Use the same color function (opacity can still be overridden by --shadow-opacity)
      const color2 = color(1.0); // Default opacity for second layer is 0.1 in examples

      return `${offsetX2} ${offsetY2} ${blur2} ${spread2} ${color2}`;
    };

    // Map shadow names to their CSS variable string structures
    const shadowMap = {
      // Single layer shadows - use base variables directly
      "shadow-2xs": `${offsetX} ${offsetY} ${blur} ${spread} ${color(0.5)}`, // Assumes vars set appropriately (e.g., y=1, blur=0, spread=0)
      "shadow-xs": `${offsetX} ${offsetY} ${blur} ${spread} ${color(0.5)}`, // Assumes vars set appropriately (e.g., y=1, blur=2, spread=0)
      "shadow-2xl": `${offsetX} ${offsetY} ${blur} ${spread} ${color(2.5)}`, // Assumes vars set appropriately (e.g., y=25, blur=50, spread=-12)

      // Two layer shadows - use base vars for layer 1, mix fixed/calculated for layer 2
      "shadow-sm": `${offsetX} ${offsetY} ${blur} ${spread} ${color(
        1.0
      )}, ${secondLayer("1px", "2px")}`,
      shadow: `${offsetX} ${offsetY} ${blur} ${spread} ${color(1.0)}, ${secondLayer("1px", "2px")}`, // Alias for the 'shadow:' example line

      "shadow-md": `${offsetX} ${offsetY} ${blur} ${spread} ${color(
        1.0
      )}, ${secondLayer("2px", "4px")}`,

      "shadow-lg": `${offsetX} ${offsetY} ${blur} ${spread} ${color(
        1.0
      )}, ${secondLayer("4px", "6px")}`,

      "shadow-xl": `${offsetX} ${offsetY} ${blur} ${spread} ${color(
        1.0
      )}, ${secondLayer("8px", "10px")}`,
    };

    return shadowMap;
  };

  const doc = root.ownerDocument || document;
  const styleId = "ztheme-shadow-overrides";
  let styleElement = doc.getElementById(styleId);
  
  // Create style element if it doesn't exist
  if (!styleElement) {
    styleElement = doc.createElement("style");
    styleElement.id = styleId;
    doc.head.appendChild(styleElement);
  }

  const shadowMap = getShadowMap(themeStyles, mode)

  // Build CSS rules for font class overrides
  const cssRules = [];
  Object.entries(shadowMap).forEach(([name, value]) => {
    if (!isSafeCssValue(value)) return;
    cssRules.push(`.${name} { box-shadow: ${value} !important; }`);
  });

  styleElement.textContent = cssRules.join("\n");
}

function loadThemeFonts(root, themeStyles) {
  try {
    const currentFonts = {
      sans: themeStyles["font-sans"],
      serif: themeStyles["font-serif"],
      mono: themeStyles["font-mono"],
    };
  
     Object.entries(currentFonts).forEach(([_type, fontValue]) => {
      const fontFamily = extractFontFamily(fontValue);
      if (fontFamily) {
        loadGoogleFont(fontFamily);
      }
    });    

    // Override font classes with theme fonts
    overrideFontClasses(root, currentFonts);
  } catch (error) {
    console.warn("Ztheme Embed: Failed to load fonts:", error);
  }
}

// ----- THEME STYLES APPLICATION -----
function applyStyleProperty(root, key, value) {
  if (typeof value === "string" && value.trim() && isSafeCssValue(value) && /^[a-z0-9-]+$/.test(key)) {
    root.style.setProperty(`--${key}`, value);
  }
};

function updateThemeModeClass(root, mode) {
  root.classList.toggle("dark", mode === "dark");
};

function applyThemeStyles(root, themeStyles, mode) {
  updateThemeModeClass(root, mode);
  // Apply light theme styles first (base styles)
  const lightStyles = themeStyles.light || {};
  for (const [key, value] of Object.entries(lightStyles)) {
    applyStyleProperty(root, key, value);
  }

  // Apply dark mode overrides
  const darkStyles = themeStyles.dark;
  if (mode === "dark" && darkStyles) {
    for (const [key, value] of Object.entries(darkStyles)) {
      applyStyleProperty(root, key, value);
    }
  }

  loadThemeFonts(root, lightStyles);  
  overrideShadowClass(root, themeStyles, mode)
};

function applyTheme(themeState) {
  const root = document.documentElement;
  if (!root || !themeState || !themeState.styles) {
    console.warn("Ztheme Embed: Missing root element or theme styles.");
    return;
  }

  const { currentMode: mode, styles: themeStyles } = themeState; 
  applyThemeStyles(root, themeStyles, mode);
};

// ----- MESSAGE SENDING -----
function sendMessageToParent(message) {
  if (window.parent && window.parent !== window) {
    try {
      window.parent.postMessage(message, "*");
    } catch (error) {
      console.warn("Ztheme Embed: Failed to send message to parent:", error);
    }
  }
};

const ZTHEME_MESSAGE = {
  PING: "ZTHEME_PING",
  PONG: "ZTHEME_PONG",
  CHECK_SHADCN: "ZTHEME_CHECK_SHADCN",
  SHADCN_STATUS: "ZTHEME_SHADCN_STATUS",
  THEME_UPDATE: "ZTHEME_THEME_UPDATE",
  THEME_APPLIED: "ZTHEME_THEME_APPLIED",
  EMBED_LOADED: "ZTHEME_EMBED_LOADED",
  EMBED_ERROR: "ZTHEME_EMBED_ERROR",
};

// ----- MAIN SCRIPT -----
(() => {
  "use strict";
  
  // Prevent multiple initialization
  if (window.zthemeEmbed) return; 

  const handleMessage = (event) => {
    // Verify the message is from the parent window
    if (event.source !== window.parent) return;
    // Verify the message has the expected structure
    if (!event.data || typeof event.data.type !== "string") return;

    // 允许的父窗口来源：脚本自身部署域名（自动适配任意部署地址）+ 本地开发入口
    const SELF_ORIGIN = (function () {
      try {
        var src = document.currentScript && document.currentScript.src;
        return src ? new URL(src).origin : window.location.origin;
      } catch (e) {
        return window.location.origin;
      }
    })();
    const ALLOWED_ORIGINS = [
      SELF_ORIGIN,
      "http://localhost:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:3001",
    ];
    if (!ALLOWED_ORIGINS.includes(event.origin)) {
      sendMessageToParent({ type: ZTHEME_MESSAGE.EMBED_ERROR, payload: { error: "Origin not allowed. Preview failed to establish the connection with Ztheme." } });
      return;
    }    
    
    const { type, payload } = event.data;

    switch (type) {
      case ZTHEME_MESSAGE.PING:
        sendMessageToParent({ type: ZTHEME_MESSAGE.PONG });
        break;

      case ZTHEME_MESSAGE.CHECK_SHADCN:
        const supportInfo = checkShadcnSupport();
        sendMessageToParent({
          type: ZTHEME_MESSAGE.SHADCN_STATUS,
          payload: supportInfo,
        });
        break;

      case ZTHEME_MESSAGE.THEME_UPDATE:
        if (payload && payload.themeState) {
          applyTheme(payload.themeState);
          sendMessageToParent({ type: ZTHEME_MESSAGE.THEME_APPLIED });
        }
        break;

      default:
        // Ignore unknown message types
        break;
    }
  };

  window.addEventListener("message", handleMessage);

  // ----- NAVIGATION TRACKING -----
  const emitNavigationUpdate = () => {
    try {
      sendMessageToParent({ type: ZTHEME_MESSAGE.NAVIGATION_UPDATE, payload: { url: window.location.href } });
    } catch (e) {
      // noop
    }
  };

  const patchHistory = () => {
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function () {
      const ret = originalPushState.apply(this, arguments);
      emitNavigationUpdate();
      return ret;
    };

    history.replaceState = function () {
      const ret = originalReplaceState.apply(this, arguments);
      emitNavigationUpdate();
      return ret;
    };
  };

  // Initial and subsequent navigation events
  try {
    patchHistory();
  } catch (e) {}
  window.addEventListener("popstate", emitNavigationUpdate);
  window.addEventListener("hashchange", emitNavigationUpdate);

  window.zthemeEmbed = {
    initialized: true,
    version: "1.0.0",
    destroy: () => {
      window.removeEventListener("message", handleMessage);
      delete window.zthemeEmbed;
    },
  };

  // Announce that the embed script is ready and send initial URL
  sendMessageToParent({ type: ZTHEME_MESSAGE.EMBED_LOADED });
  emitNavigationUpdate();
})(); 