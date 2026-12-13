import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { A11yGallery } from "@/components/a11y/gallery";
import { COMMON_STYLES } from "@/config/theme";
import type { ThemeStyles } from "@/types/theme";
import { formatThemeColorForElement } from "@/utils/apply-theme";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { defaultPresets } from "@/utils/theme-presets";
import { themeValueIssue } from "@/utils/theme-value-guard";

/**
 * 无障碍审计夹具页：/themes/<id>/a11y
 *
 * 为什么不在真实页面上跑 axe：主题变量是客户端 useEffect 写进 documentElement 的
 * （components/theme-provider.tsx），真实页面必须等 hydration，结果随时序抖动，
 * 不能当基线。这里改成服务端直出：两种模式的变量各自作用在
 * `[data-a11y-scope]` 容器上，`<style>` 里一次性写好，**不依赖任何客户端 JS**。
 *
 * 两种模式同页：一页两段，各自一套变量；axe 用 include() 按作用域分别审。
 * 页面不索引、不进 sitemap，读权限与 /audit 一致（内置预设公开，私有主题 404）。
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "无障碍夹具页",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ themeId: string }> };

type Loaded = { slug: string; label: string; styles: ThemeStyles };

/** 把一套令牌翻译成 CSS 声明串；值域校验与运行时写入同一条（themeValueIssue）。 */
function declarationsOf(styles: Record<string, unknown> | undefined): string {
  const out: string[] = [];
  for (const [key, value] of Object.entries(styles ?? {})) {
    if (typeof value !== "string" || !value) continue;
    if (!/^[a-z0-9-]+$/.test(key)) continue;
    if (themeValueIssue(key, value) !== null) continue;
    const isCommon = (COMMON_STYLES as readonly string[]).includes(key);
    out.push(`--${key}: ${isCommon ? value : formatThemeColorForElement(value)};`);
  }
  return out.join("");
}

async function load(themeId: string): Promise<Loaded | null> {
  const slug = resolveSlug(themeId.replace(/\.json$/, ""));
  const preset = defaultPresets[slug];
  if (preset) {
    return { slug, label: preset.label ?? slug, styles: preset.styles as ThemeStyles };
  }
  try {
    const theme = await getViewableTheme(slug);
    return { slug, label: theme.name ?? slug, styles: theme.styles as ThemeStyles };
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return null;
  }
}

export default async function ThemeA11yPage({ params }: PageProps) {
  const { themeId } = await params;
  const loaded = await load(themeId);
  if (!loaded) notFound();

  const light = declarationsOf(loaded.styles?.light as Record<string, unknown>);
  const dark = declarationsOf(loaded.styles?.dark as Record<string, unknown>);
  const css = `[data-a11y-scope="light"]{${light}}[data-a11y-scope="dark"]{${dark}}`;

  return (
    <div data-a11y-page="1" data-a11y-theme={loaded.slug} data-a11y-label={loaded.label}>
      <h1 className="sr-only">无障碍组件样本（{loaded.label}）</h1>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      {(["light", "dark"] as const).map((mode) => (
        <section
          key={mode}
          data-a11y-scope={mode}
          data-a11y-mode={mode}
          className="bg-background text-foreground"
        >
          <A11yGallery scope={mode} />
        </section>
      ))}
    </div>
  );
}
