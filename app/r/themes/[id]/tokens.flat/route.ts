import { NextResponse } from "next/server";

import { isThemeNotFound } from "@/lib/error-identity";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";
import { buildFlatTokenDocument } from "@/utils/export/flat-token";

/**
 * GET /r/themes/<slug>/tokens.flat
 *
 * 扁平令牌：给脚本与外部工具读的那一份（下划线键 + 颜色投影 + dark_theme）。
 * 分层版本在 /tokens（DTCG），两者共用同一个 `buildThemeTokenView`，不会漂。
 *
 * 这里刻意不支持 `?contrast=clamp`：需要钳制的消费方应当走 /tokens 并读
 * `$extensions["com.ztheme.contrast"]` 里的 adjust 记录——扁平表没有地方放审计信息，
 * 悄悄改值比不给更糟。
 *
 * 可见性沿用 getViewableTheme：已发布公开、本人未发布可读、其余 404（不区分「不存在」与「无权」）。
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
    const document = buildFlatTokenDocument({ name: theme.name, styles: theme.styles });

    return NextResponse.json(document, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return themeNotFoundResponse(slug);
  }
}
