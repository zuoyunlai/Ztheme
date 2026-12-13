import Link from "next/link";

import { relatedThemeSlugs, themeKeyColors } from "@/lib/theme-content";
import type { Theme, ThemeStyles } from "@/types/theme";
import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

interface ThemeDetailsProps {
  theme: Theme;
  author?: string | null;
  tags?: readonly string[];
}

/**
 * 主题页的服务端正文：面包屑、说明、核心色板与相关主题。
 *
 * 客户端预览负责“看效果”，这里负责可抓取的内容与内链：42 套预设之间
 * 轮转互链，避免详情页只靠 sitemap 被发现。
 */
export function ThemeDetails({ theme, author, tags = [] }: ThemeDetailsProps) {
  const name = theme.name ?? theme.id;
  const styles = sanitizeStylesForExport(theme.styles);
  const colors = themeKeyColors(styles);
  const related = relatedThemeSlugs(theme.id, Object.keys(defaultPresets), 6);
  const intro = author
    ? `${author} 分享的社区主题${tags.length > 0 ? `，标签 ${tags.join("、")}` : ""}。亮色与深色令牌同步提供，可直接导出为 CSS 变量或 shadcn registry。`
    : "Ztheme 内置主题预设。亮色与深色令牌同步提供，可直接导出为 CSS 变量或 shadcn registry。";

  return (
    <div className="mt-12 space-y-10 border-t pt-10">
      <nav aria-label="面包屑">
        <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
          <li>
            <Link href="/" className="hover:text-foreground transition-colors">
              首页
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/themes" className="hover:text-foreground transition-colors">
              主题目录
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
          {name} 主题
        </h2>
        <p className="text-muted-foreground max-w-3xl leading-relaxed">
          {intro} 下方列出核心配色与相关主题；完整分项依据见检查报告。
        </p>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span>
            字体：<code className="text-foreground">{styles.light["font-sans"] ?? "-"}</code>
          </span>
          <span>
            圆角：<code className="text-foreground">{styles.light.radius ?? "-"}</code>
          </span>
          <Link href={`/themes/${theme.id}/audit`} className="text-primary hover:underline">
            查看完整检查报告
          </Link>
        </div>
      </section>

      <section aria-labelledby="theme-colors" className="space-y-4">
        <h2 id="theme-colors" className="text-2xl font-semibold tracking-tight">
          核心配色
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {colors.map((color) => (
            <div key={color.token} className="rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <span
                  className="size-7 rounded-md border"
                  style={{ backgroundColor: color.light }}
                  title={`浅色 ${color.token}`}
                />
                <span
                  className="size-7 rounded-md border"
                  style={{ backgroundColor: color.dark }}
                  title={`深色 ${color.token}`}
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
          相关主题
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
                  href={`/themes/${slug}`}
                  className="hover:border-foreground/30 flex items-center gap-3 rounded-lg border p-3 transition-colors"
                >
                  <span className="flex size-10 shrink-0 overflow-hidden rounded-md border">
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
