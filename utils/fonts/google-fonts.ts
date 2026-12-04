import { FontInfo, GoogleFont, GoogleFontsAPIResponse } from "@/types/fonts";

export const GOOGLE_FONTS_API_URL = "https://www.googleapis.com/webfonts/v1/webfonts";

export async function fetchGoogleFonts(googleFontsApiKey: string | undefined): Promise<FontInfo[]> {
  try {
    if (!googleFontsApiKey) throw new Error("需要 Google Fonts API key");

    const response = await fetch(`${GOOGLE_FONTS_API_URL}?key=${googleFontsApiKey}`);

    if (!response.ok) throw new Error(`Google Fonts API error: ${response.status}`);

    const data: GoogleFontsAPIResponse = await response.json();

    // Transform to our format
    const fonts: FontInfo[] = data.items.map((font: GoogleFont) => ({
      family: font.family,
      category: font.category,
      variants: font.variants,
      variable: font.variants.some(
        (variant: string) => variant.includes("wght") || variant.includes("ital,wght")
      ),
    }));

    console.log(`✅ Fetched ${fonts.length} fonts from Google Fonts API`);
    return fonts;
  } catch (error) {
    console.error("获取 Google Fonts 失败：", error);
    throw error;
  }
}

// CSS 主机与 URL 构造统一在 lib/fonts-cdn.ts（默认境内镜像，可用环境变量覆盖）。
// 这里 import 进本地作用域（本文件仍要调用它），再原样导出以兼容既有 import。
import { buildFontCssUrl, LOCAL_FONT_CSS, isLocallyHosted } from "@/lib/fonts-cdn";
import { getCjkFont } from "@/lib/cjk-fonts";

export { buildFontCssUrl };

function injectLink(href: string, key: string): void {
  const existing = document.querySelector(`link[data-font-href="${key}"]`);
  if (existing) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.fontHref = key;
  document.head.appendChild(link);
}

/** 单文件中文字体：注入 @font-face（得意黑这类只有 woff2 的） */
function injectFontFace(family: string, face: { url: string; weight?: string; style?: string }): void {
  const key = "face:" + family;
  if (document.querySelector(`style[data-font-face="${key}"]`)) return;
  const style = document.createElement("style");
  style.dataset.fontFace = key;
  style.textContent = `@font-face{font-family:"${family}";src:url("${face.url}") format("woff2");font-weight:${face.weight ?? "400"};font-style:${face.style ?? "normal"};font-display:swap;}`;
  document.head.appendChild(style);
}

// Simple font loading using native browser APIs
// Just use a <link> tag - seems to be the recommended approach
export function loadGoogleFont(family: string, weights: string[] = ["400", "700"]): void {
  if (typeof document === "undefined") return;

  // 中文字体不在 Google 目录里：霞鹜文楷给整份 CSS，得意黑给单文件
  const cjk = getCjkFont(family);
  if (cjk?.system) {
    // 系统自带字体：设备上本来就有，注入反而会 404
    return;
  }
  if (cjk) {
    if (cjk.cssUrl) {
      injectLink(cjk.cssUrl, "cjk:" + cjk.family);
      return;
    }
    if (cjk.fontFace) {
      injectFontFace(cjk.family, cjk.fontFace);
      return;
    }
    // 其余中文家族 Google 上有（Noto/ZCOOL/毛笔系），继续走下面的 Google 通道
  }

  // 已自托管的家族：样式表由 layout 统一注入，这里不再打 CDN
  if (isLocallyHosted(family)) {
    injectLink(LOCAL_FONT_CSS, "local-fonts");
    return;
  }

  injectLink(buildFontCssUrl(family, weights), "google:" + family + ":" + weights.join(","));
}
