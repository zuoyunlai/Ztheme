import Link from "next/link";

import { relatedThemeSlugs, themeKeyColors } from "@/lib/theme-content";
import type { Theme, ThemeStyles } from "@/types/theme";
import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

export type ThemeDetailsLocale = "zh-CN" | "en";

interface ThemeDetailsProps {
  theme: Theme;
  author?: string | null;
  tags?: readonly string[];
  locale?: ThemeDetailsLocale;
}

const COPY = {
  "zh-CN": {
    home: "首页",
    themes: "主题目录",
    aboutSuffix: "主题",
    introTail: "亮色与深色令牌同步提供，可直接导出为 CSS 变量或 shadcn registry。",
    introNote: "下方列出核心配色与相关主题；完整分项依据见检查报告。",
    labelColon: "：",
    font: "字体",
    radius: "圆角",
    auditLink: "查看完整检查报告",
    colors: "核心配色",
    lightTitle: "浅色",
    darkTitle: "深色",
    related: "相关主题",
  },
  en: {
    home: "Home",
    themes: "Themes",
    aboutSuffix: "theme",
    introTail:
      "Light and dark tokens are provided together, ready to export as CSS variables or a shadcn registry entry.",
    introNote:
      "Core colors and related themes are listed below; see the audit report for full rule-by-rule results.",
    labelColon: ": ",
    font: "Font",
    radius: "Radius",
    auditLink: "View full audit report",
    colors: "Core colors",
    lightTitle: "Light",
    darkTitle: "Dark",
    related: "Related themes",
  },
} as const;

/**
 * 主题页的服务端正文：面包屑、说明、核心色板与相关主题。
 *
 * 客户端预览负责“看效果”，这里负责可抓取的内容与内链：42 套预设之间
 * 轮转互链，避免详情页只靠 sitemap 被发现。中英文详情页共用本组件，
 * 通过 locale 切换文案与链接前缀。
 */
export function ThemeDetails({
  theme,
  author,
  tags = [],
  locale = "zh-CN",
}: ThemeDetailsProps) {
  const copy = COPY[locale];
  const name = theme.name ?? theme.id;
  const styles = sanitizeStylesForExport(theme.styles);
  const colors = themeKeyColors(styles);
  const related = relatedThemeSlugs(theme.id, Object.keys(defaultPresets), 6);
  const intro = author
    ? locale === "en"
      ? `Community theme shared by ${author}${tags.length > 0 ? `, tagged ${tags.join(", ")}` : ""}.`
      : `${author} 分享的社区主题${tags.length > 0 ? `，标签 ${tags.join("、")}` : ""}。`
    : locale === "en"
      ? "Ztheme built-in theme preset."
      : "Ztheme 内置主题预设。";
  const homeHref = locale === "en" ? "/en" : "/";
  const themesHref = locale === "en" ? "/en/themes" : "/themes";
  const themeHref = (slug: string) => (locale === "en" ? `/en/themes/${slug}` : `/themes/${slug}`);

  return (
    <div className="mt-12 space-y-10 border-t-[length:var(--border-width)] pt-10">
      <nav aria-label={locale === "en" ? "Breadcrumb" : "面包屑"}>
        <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
          <li>
            <Link href={homeHref} className="hover:text-foreground transition-colors">
              {copy.home}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={themesHref} className="hover:text-foreground transition-colors">
              {copy.themes}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {name}
          </li>
        </ol>
      </nav>

      <section aria-labelledby="theme-about" className="space-y-3">
        <h2 id="theme-about" className="text-2xl font-semibold tracking-tight">
          {name} {copy.aboutSuffix}
        </h2>
        <p className="text-muted-foreground max-w-3xl leading-relaxed">
          {intro} {copy.introTail} {copy.introNote}
        </p>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span>
            {copy.font}
            {copy.labelColon}
            <code className="text-foreground">{styles.light["font-sans"] ?? "-"}</code>
          </span>
          <span>
            {copy.radius}
            {copy.labelColon}
            <code className="text-foreground">{styles.light.radius ?? "-"}</code>
          </span>
          <Link href={`/themes/${theme.id}/audit`} className="text-primary hover:underline">
            {copy.auditLink}
          </Link>
        </div>
      </section>

      <section aria-labelledby="theme-colors" className="space-y-4">
        <h2 id="theme-colors" className="text-2xl font-semibold tracking-tight">
          {copy.colors}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {colors.map((color) => (
            <div key={color.token} className="rounded-lg border-[length:var(--border-width)] p-3">
              <div className="flex items-center gap-2">
                <span
                  className="size-7 rounded-md border-[length:var(--border-width)]"
                  style={{ backgroundColor: color.light }}
                  title={`${copy.lightTitle} ${color.token}`}
                />
                <span
                  className="size-7 rounded-md border-[length:var(--border-width)]"
                  style={{ backgroundColor: color.dark }}
                  title={`${copy.darkTitle} ${color.token}`}
                />
                <span className="text-xs font-medium">{color.token}</span>
              </div>
              <code
                className="text-muted-foreground mt-2 block truncate text-[10px]"
                title={`${color.light} / ${color.dark}`}
              >
                {color.light} / {color.dark}
              </code>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="theme-related" className="space-y-4">
        <h2 id="theme-related" className="text-2xl font-semibold tracking-tight">
          {copy.related}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {related.map((slug) => {
            const preset = defaultPresets[slug];
            if (!preset) return null;
            const presetStyles = sanitizeStylesForExport(preset.styles as ThemeStyles).light;
            const background = presetStyles.background ?? "#ffffff";
            const primary = presetStyles.primary ?? "#000000";
            return (
              <li key={slug}>
                <Link
                  href={themeHref(slug)}
                  className="hover:border-foreground/30 flex items-center gap-3 rounded-lg border-[length:var(--border-width)] p-3 transition-colors"
                >
                  <span className="flex size-10 shrink-0 overflow-hidden rounded-md border-[length:var(--border-width)]">
                    <span className="h-full w-1/2" style={{ backgroundColor: background }} />
                    <span className="h-full w-1/2" style={{ backgroundColor: primary }} />
                  </span>
                  <span className="text-sm font-medium">
                    {presetDisplayName(slug, preset.label)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
