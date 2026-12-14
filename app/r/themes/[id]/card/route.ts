import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { renderThemeCard } from "@/utils/theme-card";
import { defaultPresets } from "@/utils/theme-presets";
import { getPresetRules } from "@/utils/preset-rules";
import { presetDisplayName } from "@/utils/preset-names";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import type { ThemeStyles } from "@/types/theme";
import { legacyJsonError } from "@/lib/error-response";

/**
 * GET /r/themes/<slug>/card
 *
 * 一份「给人给 agent 看」的规格卡（Markdown）：定位 + 令牌摘要 + 硬约束 + 建议 + 最小用法。
 * 生成逻辑在 utils/theme-card.ts（纯函数，有单测）；这里只负责取数与缓存头。
 */

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = resolveSlug(id.replace(/\.json$/, ""));
  const preset = defaultPresets[slug];

  if (preset) {
    const body = renderThemeCard({
      slug,
      label: presetDisplayName(slug, preset.label),
      origin: "内置预设",
      styles: preset.styles,
      source: getPresetRules(slug, preset.label ?? slug, preset.styles).source,
    });
    return new Response(body, {
      headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600" },
    });
  }

  try {
    const theme = await getViewableTheme(slug);
    const body = renderThemeCard({
      slug,
      label: theme.name,
      origin: "用户/社区主题",
      styles: sanitizeStylesForExport(theme.styles as ThemeStyles),
      source: "derived",
    });
    return new Response(body, {
      headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "private, no-store" },
    });
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
  }
}
