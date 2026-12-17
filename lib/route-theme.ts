import { NextResponse } from "next/server";

import { getPublicTheme, getViewableTheme } from "@/lib/theme-visibility";
import { normalizeThemeId } from "@/lib/theme-path";
import type { ThemeStyles } from "@/types/theme";
import { resolveBuiltInPreset } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

export type RouteTheme = {
  /** 已去掉 .json 并解析别名的 slug */
  slug: string;
  /** 英文原名（内置预设取 label，缺失回落 slug）；机器可读导出与兼容字段用 */
  name: string;
  /** 展示名（内置预设中文主名优先）；卡片、规则、v0 与审计展示用 */
  displayName: string;
  styles: ThemeStyles;
  builtIn: boolean;
};

export type ResolveRouteThemeOptions = {
  /** public = 仅已发布主题；viewable = 已发布或本人未发布 */
  visibility: "public" | "viewable";
  /** 内置预设取原始样式还是补默认值后的样式 */
  preset?: "merged" | "raw";
  /** 是否对导出的样式做统一清洗 */
  sanitize?: boolean;
};

/**
 * 路由层统一取主题：内置预设优先（含别名解析），否则按可见性查库。
 *
 * 各导出路由的差异收敛在这里：preset 的取法（merged / raw）、可见性（public / viewable）
 * 与是否 sanitize。别名解析统一走 normalizeThemeId，避免部分入口漏掉别名导致 404。
 */
export async function resolveRouteTheme(
  rawId: string,
  options: ResolveRouteThemeOptions
): Promise<RouteTheme> {
  const slug = normalizeThemeId(rawId);
  const sanitize = options.sanitize === true;

  const preset = resolveBuiltInPreset(slug);
  if (preset) {
    const styles = (options.preset ?? "merged") === "raw" ? preset.rawStyles : preset.styles;
    return {
      slug,
      name: preset.label,
      displayName: preset.displayName,
      styles: sanitize ? sanitizeStylesForExport(styles) : styles,
      builtIn: true,
    };
  }

  const theme =
    options.visibility === "public" ? await getPublicTheme(slug) : await getViewableTheme(slug);
  const styles = theme.styles as ThemeStyles;
  return {
    slug,
    name: theme.name,
    displayName: theme.name,
    styles: sanitize ? sanitizeStylesForExport(styles) : styles,
    builtIn: false,
  };
}

export function themeNotFoundResponse(slug: string) {
  return NextResponse.json({ error: "theme_not_found", slug }, { status: 404 });
}
