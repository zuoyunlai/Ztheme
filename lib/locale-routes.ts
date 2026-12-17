import type { Metadata } from "next";

export type SiteLocale = "zh-CN" | "en";

/** 已在英文站镜像的路径（营销页 + 主题详情）；sitemap 的静态清单由此派生。 */
export const MIRRORED_EXACT = new Set([
  "/",
  "/themes",
  "/pricing",
  "/ai",
  "/figma",
  "/cli",
  "/extract",
  "/community",
]);

/** 规范化路径：补前导斜杠、去尾斜杠、剥离已有的 /en 前缀。 */
function normalizePath(path: string): string {
  const withLeading = path.startsWith("/") ? path : `/${path}`;
  const trimmed =
    withLeading.length > 1 && withLeading.endsWith("/")
      ? withLeading.slice(0, -1)
      : withLeading;
  if (trimmed === "/en") return "/";
  return trimmed.startsWith("/en/") ? trimmed.slice(3) : trimmed;
}

/** 中文保持无前缀；英文统一挂在 /en 下。 */
export function localizedPath(locale: SiteLocale, path: string): string {
  const normalized = normalizePath(path);
  if (locale === "zh-CN") return normalized;
  return normalized === "/" ? "/en" : `/en${normalized}`;
}

export function isMirroredPath(path: string): boolean {
  const normalized = normalizePath(path);
  if (MIRRORED_EXACT.has(normalized)) return true;
  return /^\/themes\/[^/]+$/.test(normalized);
}

/** 语言切换：镜像页保留当前路径，中文独有页面回落到目标语言首页。 */
export function alternateLocalePath(pathname: string, target: SiteLocale): string {
  const normalized = normalizePath(pathname);
  const base = isMirroredPath(normalized) ? normalized : "/";
  return localizedPath(target, base);
}

/**
 * 双语页面的 canonical 与 hreflang。
 *
 * x-default 指向中文，与站点主语言一致；只有真实存在英文镜像的路径才输出，
 * 避免给 /editor/theme、/settings 之类中文独有页面造出不存在的英文链接。
 */
export function localeAlternates(
  locale: SiteLocale,
  path: string
): Metadata["alternates"] | undefined {
  if (!isMirroredPath(path)) return undefined;
  const zh = localizedPath("zh-CN", path);
  const en = localizedPath("en", path);
  return {
    canonical: locale === "en" ? en : zh,
    languages: {
      "zh-CN": zh,
      en,
      "x-default": zh,
    },
  };
}
