import { NextResponse } from "next/server";

import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import type { ThemeStyles } from "@/types/theme";
import { legacyJsonError } from "@/lib/error-response";

/**
 * GET /r/themes/<slug>/brands
 *
 * 多品牌 token 集（P2）。内置预设通常没有品牌，返回空对象；
 * 用户/社区主题若带 `brands` 则原样给出——AI 拿到后可用
 * `<html data-brand="x">` 切换，不必解析整份 CSS。
 *
 * 可见性沿用 getViewableTheme：已发布公开、本人未发布可读、其余 404。
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const slug = id.replace(/\.json$/, "");

  try {
    const builtIn = getBuiltInThemeStyles(slug);
    const styles = builtIn ? builtIn.styles : (await getViewableTheme(slug)).styles;
    const safeStyles = sanitizeStylesForExport(styles as ThemeStyles);
    const brands = safeStyles.brands ?? {};

    return NextResponse.json(
      { slug, count: Object.keys(brands).length, brands },
      { headers: { "cache-control": "private, no-store" } }
    );
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
  }
}
