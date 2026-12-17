import { NextResponse } from "next/server";

import { isThemeNotFound } from "@/lib/error-identity";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";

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
  const slug = normalizeThemeId(id);

  try {
    const theme = await resolveRouteTheme(id, {
      visibility: "viewable",
      sanitize: true,
    });
    const brands = theme.styles.brands ?? {};

    return NextResponse.json(
      { slug, count: Object.keys(brands).length, brands },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return themeNotFoundResponse(slug);
  }
}
