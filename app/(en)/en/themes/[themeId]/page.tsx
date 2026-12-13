import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";

import { getPublicTheme } from "@/actions/themes";
import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { ThemePreview } from "@/components/theme-preview";
import { Button } from "@/components/ui/button";
import { isThemeNotFound } from "@/lib/error-identity";
import { serializeJsonLd } from "@/lib/json-ld";
import { pageMetadata, themeSeoDescriptionEn } from "@/lib/seo";
import { breadcrumbJsonLd, themeCreativeWorkJsonLd } from "@/lib/structured-data";
import { isJsonThemeId, normalizeThemeId } from "@/lib/theme-path";
import { themeKeyColors, relatedThemeSlugs } from "@/lib/theme-content";
import { absoluteUrl } from "@/lib/site";
import type { ThemeStyles } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

interface EnThemePageProps {
  params: Promise<{ themeId: string }>;
}

interface EnTheme {
  id: string;
  name: string;
  styles: ThemeStyles;
  isPreset: boolean;
}

async function loadEnTheme(rawId: string): Promise<EnTheme | null> {
  const slug = normalizeThemeId(rawId);
  const preset = defaultPresets[slug];
  if (preset) {
    return {
      id: slug,
      name: preset.label ?? slug,
      styles: preset.styles as ThemeStyles,
      isPreset: true,
    };
  }

  try {
    const theme = await getPublicTheme(slug);
    return {
      id: theme.id,
      name: theme.name ?? theme.id,
      styles: theme.styles as ThemeStyles,
      isPreset: false,
    };
  } catch (error) {
    if (isThemeNotFound(error)) return null;
    throw error;
  }
}

export async function generateMetadata({ params }: EnThemePageProps): Promise<Metadata> {
  const { themeId } = await params;
  const theme = await loadEnTheme(themeId);

  if (!theme) {
    return { title: "Theme not found", robots: { index: false, follow: false } };
  }

  return pageMetadata({
    locale: "en",
    title: theme.name,
    description: themeSeoDescriptionEn({ name: theme.name }),
    path: `/themes/${theme.id}`,
    images: [
      {
        url: `/en/og/theme/${theme.id}`,
        width: 1200,
        height: 630,
        alt: `${theme.name} theme preview`,
      },
    ],
    robots: { index: true, follow: true },
  });
}

export default async function EnThemePage({ params }: EnThemePageProps) {
  const { themeId } = await params;
  if (isJsonThemeId(themeId)) {
    permanentRedirect(`/en/themes/${normalizeThemeId(themeId)}`);
  }
  const theme = await loadEnTheme(themeId);
  if (!theme) notFound();

  const styles = sanitizeStylesForExport(theme.styles);
  const colors = themeKeyColors(styles);
  const related = relatedThemeSlugs(theme.id, Object.keys(defaultPresets), 6);
  const path = `/en/themes/${theme.id}`;
  const jsonLd = [
    breadcrumbJsonLd([
      { name: "Home", path: "/en" },
      { name: "Themes", path: "/en/themes" },
      { name: theme.name, path },
    ]),
    themeCreativeWorkJsonLd({
      name: theme.name,
      path,
      language: "en",
      image: absoluteUrl(`/en/og/theme/${theme.id}`),
    }),
  ];

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-10 md:px-6 md:py-14">
        <nav aria-label="Breadcrumb">
          <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
            <li>
              <Link href="/en" className="hover:text-foreground transition-colors">
                Home
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href="/en/themes" className="hover:text-foreground transition-colors">
                Themes
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li aria-current="page" className="text-foreground">
              {theme.name}
            </li>
          </ol>
        </nav>

        <div className="mt-6 flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">{theme.name}</h1>
            <p className="text-muted-foreground max-w-2xl">
              {theme.isPreset ? "Built-in preset" : "Published community theme"} with light and dark
              tokens, ready for CSS variables or a shadcn registry entry.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link
                href={
                  theme.isPreset ? `/editor/theme?preset=${theme.id}` : `/editor/theme`
                }
              >
                Open in editor
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/themes/${theme.id}/audit`}>View audit report</Link>
            </Button>
          </div>
        </div>
        <p className="text-muted-foreground mt-2 text-xs">
          The editor and audit report are currently in Chinese; tokens and exports are
          language-neutral.
        </p>

        <div className="relative mt-8 h-56 overflow-hidden rounded-2xl border sm:h-64">
          <ThemePreview styles={styles.light} name={theme.name} />
        </div>

        <section aria-labelledby="colors" className="mt-12 space-y-4 border-t pt-10">
          <h2 id="colors" className="text-2xl font-semibold tracking-tight">
            Core colors
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {colors.map((color) => (
              <div key={color.token} className="rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <span
                    className="size-7 rounded-md border"
                    style={{ backgroundColor: color.light }}
                    title={`Light ${color.token}`}
                  />
                  <span
                    className="size-7 rounded-md border"
                    style={{ backgroundColor: color.dark }}
                    title={`Dark ${color.token}`}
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

        <section aria-labelledby="related" className="mt-12 space-y-4">
          <h2 id="related" className="text-2xl font-semibold tracking-tight">
            Related themes
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((slug) => {
              const preset = defaultPresets[slug];
              if (!preset) return null;
              return (
                <li key={slug}>
                  <Link
                    href={`/en/themes/${slug}`}
                    className="hover:border-foreground/30 flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors"
                  >
                    <span className="text-sm font-medium">{preset.label ?? slug}</span>
                    <span className="text-muted-foreground text-xs">{slug}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
      <SiteFooterEn />
    </div>
  );
}
