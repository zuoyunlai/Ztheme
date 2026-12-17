// 字体 CSS 主机（唯一真源）。
//
// 此前 buildFontCssUrl 在 utils/fonts/google-fonts.ts 与 components/theme-script.tsx
// 里各写一遍，都硬编码 fonts.googleapis.com。默认改为境内可用的镜像
// fonts.googleapis.cn（实测与官方返回一致），并允许用环境变量覆盖：
//   NEXT_PUBLIC_FONT_CSS_ORIGIN="https://fonts.googleapis.com"
// 用 NEXT_PUBLIC_ 前缀是因为首屏内联脚本与客户端代码都要读到同一个值。
export const FONT_CSS_ORIGIN =
  process.env.NEXT_PUBLIC_FONT_CSS_ORIGIN ?? "https://fonts.googleapis.cn";

/**
 * 本地自托管字体（data/local-fonts.json）。空清单时一切照旧走 CDN；
 * 一旦某个家族被自托管，加载器就不再为它请求 fonts.googleapis.com。
 */
import localFontsJson from "@/data/local-fonts.json";

type LocalFontManifest = {
  families?: Record<string, { weights?: string[]; files?: Record<string, string> }>;
};

/** 本地字体样式表（含全部已托管家族的 @font-face；浏览器只下载实际用到的字面）。 */
export const LOCAL_FONT_CSS = "/fonts/local-fonts.css";

const LOCAL_FAMILIES = new Set(
  Object.keys((localFontsJson as LocalFontManifest).families ?? {}).map((name) =>
    name.toLowerCase()
  )
);

/** 自托管家族清单（顺序与清单文件一致；投递方案与门禁共用）。 */
export const LOCAL_FAMILY_LIST: readonly string[] = Object.freeze(
  Object.keys((localFontsJson as LocalFontManifest).families ?? {})
);

/** 该家族是否已本地托管（大小写不敏感）。 */
export function isLocallyHosted(family: string): boolean {
  return LOCAL_FAMILIES.has(family.trim().toLowerCase());
}

/** 纯函数版 CSS URL 构造（可序列化给首屏内联脚本，origin 由调用方传入）。 */
export function fontCssUrl(origin: string, family: string, weights: readonly string[]): string {
  const encodedFamily = encodeURIComponent(family);
  const weightsParam = weights.join(";");
  return `${origin}/css2?family=${encodedFamily}:wght@${weightsParam}&display=swap`;
}

export function buildFontCssUrl(family: string, weights: string[] = ["400"]): string {
  return fontCssUrl(FONT_CSS_ORIGIN, family, weights);
}

/** 单文件 @font-face CSS（客户端注册表与首屏内联脚本共用同一模板）。 */
export function fontFaceCss(
  family: string,
  face: { url: string; weight?: string; style?: string }
): string {
  return (
    `@font-face{font-family:"${family}";` +
    `src:url("${face.url}") format("woff2");` +
    `font-weight:${face.weight ?? "400"};` +
    `font-style:${face.style ?? "normal"};` +
    `font-display:swap;}`
  );
}
