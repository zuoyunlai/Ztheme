import { isThemeNotFound } from "@/lib/error-identity";
import { themeCacheHeaders } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";
import { renderThemeCard } from "@/utils/theme-card";
import { getPresetRules } from "@/utils/preset-rules";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

/**
 * GET /r/themes/<slug>/card
 *
 * 一份「给人给 agent 看」的规格卡（Markdown）：定位 + 令牌摘要 + 硬约束 + 建议 + 最小用法。
 * 生成逻辑在 utils/theme-card.ts（纯函数，有单测）；这里只负责取数与缓存头。
 */

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = normalizeThemeId(id);

  try {
    const theme = await resolveRouteTheme(id, {
      visibility: "viewable",
      preset: "raw",
    });
    const styles = theme.builtIn
      ? theme.styles
      : sanitizeStylesForExport(theme.styles);
    const body = renderThemeCard({
      slug: theme.slug,
      label: theme.displayName,
      origin: theme.builtIn ? "内置预设" : "用户/社区主题",
      styles,
      source: theme.builtIn
        ? getPresetRules(theme.slug, theme.displayName, theme.styles).source
        : "derived",
    });
    return new Response(body, {
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        ...themeCacheHeaders(theme.builtIn),
      },
    });
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return themeNotFoundResponse(slug);
  }
}
