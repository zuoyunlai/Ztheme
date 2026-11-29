import { getPublicTheme } from "@/actions/themes";
import { renderAuditBadgeSvg, type AuditBadgeStyle } from "@/utils/audit-badge";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { assembleAudit } from "@/utils/theme-audit";
import { defaultPresets } from "@/utils/theme-presets";
import type { StylesLike } from "@/utils/contrast-check";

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

const CACHE = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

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

  const preset = defaultPresets[slug];
  let styles: StylesLike;
  let auditLabel: string;
  let origin: string;
  let source: "curated" | "derived";

  if (preset) {
    styles = preset.styles;
    auditLabel = preset.label ?? slug;
    origin = "内置预设";
    source = "curated";
  } else {
    try {
      const theme = await getPublicTheme(slug);
      styles = theme.styles;
      auditLabel = theme.name ?? slug;
      origin = "用户/社区主题";
      source = "derived";
    } catch (error) {
      // 跨 bundle 时 instanceof 会失效，按 name 判定（与 /themes/[themeId] 一致）
      if ((error as Error)?.name !== "ThemeNotFoundError") throw error;
      return plain404();
    }
  }

  const report = assembleAudit({ slug, label: auditLabel, origin, source, styles });
  const svg = renderAuditBadgeSvg({ label, state: report.badgeState, style });

  return new Response(svg, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": CACHE },
  });
}
