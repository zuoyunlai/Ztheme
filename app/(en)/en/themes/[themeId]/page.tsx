import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";

import { getCommunityDataForTheme } from "@/actions/community-themes";
import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { ThemePreview } from "@/components/theme-preview";
import { ThemeDetails } from "@/components/theme/theme-details";
import { Button } from "@/components/ui/button";
import { serializeJsonLd } from "@/lib/json-ld";
import { pageMetadata, themeSeoDescriptionEn } from "@/lib/seo";
import { breadcrumbJsonLd, themeCreativeWorkJsonLd } from "@/lib/structured-data";
import { isJsonThemeId, normalizeThemeId } from "@/lib/theme-path";
import { loadThemeDetail } from "@/lib/theme-detail";
import { absoluteUrl } from "@/lib/site";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

interface EnThemePageProps {
  params: Promise<{ themeId: string }>;
}

export async function generateMetadata({ params }: EnThemePageProps): Promise<Metadata> {
  const { themeId } = await params;
  const slug = normalizeThemeId(themeId);
  const [loaded, community] = await Promise.all([
    loadThemeDetail(themeId, { allowPrivate: false }),
    getCommunityDataForTheme(slug),
  ]);

  if (!loaded) {
    return { title: "Theme not found", robots: { index: false, follow: false } };
  }

  const { theme } = loaded;
  return pageMetadata({
    locale: "en",
    title: theme.name,
    description: themeSeoDescriptionEn({
      name: theme.name,
      author: community?.author?.name,
      tags: community?.tags ?? [],
    }),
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

  const slug = normalizeThemeId(themeId);
  const [loaded, community] = await Promise.all([
    loadThemeDetail(themeId, { allowPrivate: false }),
    getCommunityDataForTheme(slug),
  ]);
  if (!loaded) notFound();

  const { theme, isPreset } = loaded;
  const styles = sanitizeStylesForExport(theme.styles);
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
      author: community?.author?.name,
      datePublished: community?.publishedAt,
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
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight md:text-5xl">{theme.name}</h1>
            <p className="text-muted-foreground max-w-2xl">
              {isPreset ? "Built-in preset" : "Published community theme"} with light and dark
              tokens, ready for CSS variables or a shadcn registry entry.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href={isPreset ? `/editor/theme?preset=${theme.id}` : `/editor/theme`}>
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

        <div className="relative mt-8 h-56 overflow-hidden rounded-2xl border-[length:var(--border-width)] sm:h-64">
          <ThemePreview styles={styles.light} name={theme.name} />
        </div>

        <ThemeDetails
          theme={theme}
          locale="en"
          author={community?.author?.name}
          tags={community?.tags ?? []}
        />
      </main>
      <SiteFooterEn />
    </div>
  );
}
