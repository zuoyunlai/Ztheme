import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { AuditView } from "@/components/audit/audit-view";
import { AuditExplainPanel } from "@/components/audit/audit-explain";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { COMMON_STYLES, defaultDarkThemeStyles, defaultLightThemeStyles } from "@/config/theme";
import { absoluteUrl } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";
import { loadThemeDetail } from "@/lib/theme-detail";
import type { ThemeStyles } from "@/types/theme";
import { assembleAudit, type AuditReport } from "@/utils/theme-audit";
import { a11yForTheme } from "@/utils/a11y-baseline";
import { collectThemeCssVars } from "@/utils/theme-apply-core.mjs";
import { themeValueIssue } from "@/utils/theme-value-guard";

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

/**
 * 把一套令牌翻译成带 `!important` 的 CSS 声明串（值域校验与运行时写入口径一致）。
 *
 * 为什么必须 `!important`：首屏 ThemeScript 与 ThemeProvider 都会把当前主题（往往是
 * 用户上次的草稿或站点默认）以**内联样式**写到 `<html>` 上，inline 优先级高于普通
 * 样式表规则。不压过它的话，要等客户端 useEffect 跑完才换肤，首屏/无 JS 会先闪一下
 * 默认主题。离页时本 `<style>` 随页面卸载，ThemeProvider 的内联变量重新接管。
 */
function declarationsOf(vars: Record<string, string>): string {
  const out: string[] = [];
  for (const [key, value] of Object.entries(vars)) {
    if (!/^[a-z0-9-]+$/.test(key) || typeof value !== "string" || !value) continue;
    if (themeValueIssue(key, value) !== null) continue;
    out.push(`--${key}: ${value} !important`);
  }
  return out.join(";");
}

/** 审计页的亮/暗两套主题变量；服务端直出，首屏即跟随被审计主题。 */
function auditThemeCss(styles: ThemeStyles): string {
  const light = declarationsOf(
    collectThemeCssVars(
      styles,
      "light",
      COMMON_STYLES,
      defaultLightThemeStyles,
      defaultDarkThemeStyles
    ) as Record<string, string>
  );
  const dark = declarationsOf(
    collectThemeCssVars(
      styles,
      "dark",
      COMMON_STYLES,
      defaultLightThemeStyles,
      defaultDarkThemeStyles
    ) as Record<string, string>
  );
  return `:root{${light}}html.dark{${dark}}`;
}

const loadAudit = cache(async function loadAudit(themeId: string): Promise<Loaded | null> {
  // 徽章端点只做公开读取：已发布主题可嵌入，私有草稿嵌出去一定是 404。
  // 加载器先按公开路径取，取不到再按「本人草稿」取，并把公开性传回。
  const loaded = await loadThemeDetail(themeId, { allowPrivate: true });
  if (!loaded) return null;

  const { theme, isPreset, isPublic } = loaded;
  return {
    isPreset,
    isPublic,
    styles: theme.styles,
    audit: assembleAudit({
      slug: theme.id,
      label: theme.name,
      origin: isPreset ? "内置预设" : "用户/社区主题",
      source: isPreset ? "curated" : "derived",
      styles: theme.styles,
    }),
  };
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
          url: `/og/theme/${themeId}`,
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
      <style data-audit-theme dangerouslySetInnerHTML={{ __html: auditThemeCss(loaded.styles) }} />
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
