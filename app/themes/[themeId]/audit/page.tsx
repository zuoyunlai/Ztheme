import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getViewableTheme, getPublicTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { AuditView } from "@/components/audit/audit-view";
import { AuditExplainPanel } from "@/components/audit/audit-explain";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { absoluteUrl } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";
import type { ThemeStyles } from "@/types/theme";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { assembleAudit, type AuditReport } from "@/utils/theme-audit";
import { a11yForTheme } from "@/utils/a11y-baseline";
import { defaultPresets } from "@/utils/theme-presets";

/**
 * 公开审计页：/themes/<id>/audit
 *
 * 只负责取数与渲染，判定全部来自 assembleAudit（与徽章、/rules 同一口径）。
 * 取数顺序与 /r/themes/<id>/rules 一致：先内置预设，再 getViewableTheme。
 * 未发布且非本人按「不存在」处理，不返回 403，避免成为草稿存在性探测器。
 */
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ themeId: string }>;
};

type Loaded = { audit: AuditReport; styles: ThemeStyles; isPreset: boolean; isPublic: boolean };

const loadAudit = cache(async function loadAudit(themeId: string): Promise<Loaded | null> {
  const slug = resolveSlug(themeId.replace(/\.json$/, ""));
  const preset = defaultPresets[slug];

  if (preset) {
    return {
      isPreset: true,
      isPublic: true,
      styles: preset.styles as ThemeStyles,
      audit: assembleAudit({
        slug,
        label: preset.label ?? slug,
        origin: "内置预设",
        source: "curated",
        styles: preset.styles,
      }),
    };
  }

  // 徽章端点只做公开读取：已发布主题可嵌入，私有草稿嵌出去一定是 404。
  // 所以先按公开路径取，取不到再按「本人草稿」取，并把公开性传给视图。
  try {
    const published = await getPublicTheme(slug);
    return {
      isPreset: false,
      isPublic: true,
      styles: published.styles,
      audit: assembleAudit({
        slug,
        label: published.name ?? slug,
        origin: "用户/社区主题",
        source: "derived",
        styles: published.styles,
      }),
    };
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
  }

  try {
    const theme = await getViewableTheme(slug);
    return {
      isPreset: false,
      isPublic: false,
      styles: theme.styles,
      audit: assembleAudit({
        slug,
        label: theme.name ?? slug,
        origin: "用户/社区主题",
        source: "derived",
        styles: theme.styles,
      }),
    };
  } catch (error) {
    if (isThemeNotFound(error)) return null;
    throw error;
  }
});

// 注意：不要在 generateMetadata 里调 notFound()，状态码由页面组件负责
// （与 app/themes/[themeId]/page.tsx 的同类注释一致）。
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { themeId } = await params;
  const loaded = await loadAudit(themeId).catch(() => null);

  if (!loaded) {
    return { title: "主题未找到", robots: { index: false, follow: false } };
  }

  const { audit, isPreset } = loaded;
  const themePath = `/themes/${themeId}`;
  const title = `${audit.label} 契约自检`;
  const description = `查看 ${audit.label} 的对比度、规则与 CJK 分项依据，以及可嵌入的徽章。`;
  return {
    ...pageMetadata({
      title,
      description,
      path: `${themePath}/audit`,
      images: [
        {
          url: `${themePath}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: `${audit.label} 主题预览`,
        },
      ],
    }),
    // 与主题页内容高度重复：可分享、可 follow，但不参与搜索竞争
    robots: { index: false, follow: true },
    ...(isPreset ? {} : { alternates: { canonical: absoluteUrl(themePath) } }),
  };
}

export default async function ThemeAuditPage({ params }: PageProps) {
  const { themeId } = await params;
  const loaded = await loadAudit(themeId);

  if (!loaded) {
    notFound();
  }

  const badgeUrl = absoluteUrl(`/r/themes/${loaded.audit.slug}/badge`);
  const auditUrl = absoluteUrl(`/themes/${themeId}/audit`);

  return (
    <div className="flex flex-1 flex-col">
      <PageViewBeacon event="AUDIT_VIEWED" properties={{ slug: loaded.audit.slug }} />
      <div className="container mx-auto px-4 py-8">
        <AuditView
          report={loaded.audit}
          styles={loaded.styles}
          themeId={themeId}
          isPreset={loaded.isPreset}
          isPublic={loaded.isPublic}
          badgeUrl={badgeUrl}
          auditUrl={auditUrl}
          a11y={a11yForTheme(loaded.audit.slug)}
        />
        <AuditExplainPanel themeId={themeId} />
      </div>
    </div>
  );
}
