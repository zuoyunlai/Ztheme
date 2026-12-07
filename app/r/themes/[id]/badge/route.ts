import { unstable_cache } from "next/cache";

import { getPublicTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { renderAuditBadgeSvg, type AuditBadgeStyle } from "@/utils/audit-badge";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { assembleAudit, type AuditBadgeState } from "@/utils/theme-audit";
import { defaultPresets } from "@/utils/theme-presets";
import { CACHE_TAGS } from "@/utils/cache-tags";
import { absoluteUrl } from "@/lib/site";

/**
 * GET /r/themes/<id>/badge
 *
 * 可嵌入的契约自检徽章。只对**公开可读**的主题开放：
 * - 内置预设
 * - 已发布到社区的主题（getPublicTheme）
 *
 * 私有主题一律 404：SVG 请求带不了凭证，若返回 200 就等于给了一个草稿存在性
 * 探测接口，而且徽章一旦贴出去就是永久公开。这里不回 403，避免区分「不存在」
 * 与「无权看」。
 */
export const runtime = "nodejs";

const CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";

type BadgeData = { state: AuditBadgeState; label: string };

/**
 * 判定结果按主题缓存，不按 label 缓存。
 *
 * label 是查询参数、每个新值都是一次 CDN miss；如果随请求重算整份
 * assembleAudit，随便换 label 就能让这个公开端点反复做全量对比度计算。
 * 这里只缓存与 label 无关的结论，SVG 渲染本身是纯字符串拼接。
 */
const loadBadgeData = unstable_cache(
  async (slug: string): Promise<BadgeData | null> => {
    const preset = defaultPresets[slug];
    if (preset) {
      const label = preset.label ?? slug;
      const report = assembleAudit({
        slug,
        label,
        origin: "内置预设",
        source: "curated",
        styles: preset.styles,
      });
      return { state: report.badgeState, label };
    }

    try {
      const theme = await getPublicTheme(slug);
      const label = theme.name ?? slug;
      const report = assembleAudit({
        slug,
        label,
        origin: "用户/社区主题",
        source: "derived",
        styles: theme.styles,
      });
      return { state: report.badgeState, label };
    } catch (error) {
      // 跨 bundle 时 instanceof 会失效，按 name 判定（与 /themes/[themeId] 一致）
      if (!isThemeNotFound(error)) throw error;
      return null;
    }
  },
  ["theme-audit-badge"],
  // 下架/重新发布时 unpublishTheme 会 revalidateTag(CACHE_TAGS.communityThemes)
  { revalidate: 3600, tags: [CACHE_TAGS.communityThemes] }
);

function plain404() {
  return new Response("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = resolveSlug(id.replace(/\.svg$/, ""));

  const url = new URL(req.url);
  const label = url.searchParams.get("label") ?? undefined;
  const style: AuditBadgeStyle = url.searchParams.get("style") === "flat-square" ? "flat-square" : "flat";

  const data = await loadBadgeData(slug);
  if (!data) return plain404();

  // 只有内置预设发布了 verified.json；社区主题的自定义结论没有发布面，
  // 不能把徽章链到一个必然 404 的地址。
  // 徽章是给别人贴出去的永久链接：目标地址取配置的对外域名，
  // 不用请求的 Host（后者可被伪造，把徽章链到攻击者站点）。
  const target = defaultPresets[slug]
    ? absoluteUrl(`/r/themes/${slug}/verified`)
    : undefined;
  const svg = renderAuditBadgeSvg({
    label,
    state: data.state,
    style,
    target,
  });

  return new Response(svg, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": CACHE },
  });
}
