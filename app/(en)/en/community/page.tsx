import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";

import { getCommunityThemes } from "@/actions/community-themes";
import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { ThemePreview } from "@/components/theme-preview";
import { pageMetadata } from "@/lib/seo";
import type { CommunityTheme } from "@/types/community";
import { formatDate as formatLocalizedDate } from "@/utils/format-date";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Community themes",
  description:
    "Explore themes published by the Ztheme community. Each entry opens a full preview with light and dark tokens and a checks report.",
  path: "/community",
});

function formatDate(value: string): string {
  return formatLocalizedDate(
    value,
    { year: "numeric", month: "short", day: "numeric" },
    "en-US"
  );
}

export default async function EnCommunityPage() {
  let themes: CommunityTheme[] = [];
  try {
    const page = await getCommunityThemes("popular", undefined, 24, "all", [], "all");
    themes = page.themes;
  } catch {
    themes = [];
  }

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-20">
        <div className="max-w-2xl space-y-3">
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Community themes</h1>
          <p className="text-muted-foreground text-base leading-relaxed">
            Themes published by the Ztheme community. Open one to see the full palette, light and
            dark tokens, and the checks report.
          </p>
        </div>

        {themes.length === 0 ? (
          <div className="mt-16 rounded-xl border-[length:var(--border-width)] border-dashed p-12 text-center">
            <h2 className="text-lg font-semibold">No published themes yet</h2>
            <p className="text-muted-foreground mx-auto mt-2 max-w-md text-sm">
              Be the first: save a theme in the editor and publish it from the settings page.
            </p>
            <Link
              href="/editor/theme"
              className="text-primary mt-4 inline-block text-sm font-medium hover:underline"
            >
              Open the editor
            </Link>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-6">
            {themes.map((theme) => (
              <Link key={theme.id} href={`/en/themes/${theme.themeId}`} className="group space-y-2">
                <div className="relative h-40 overflow-hidden rounded-xl border-[length:var(--border-width)] shadow-sm transition-all group-hover:border-foreground/20 group-hover:shadow-md">
                  <ThemePreview styles={theme.styles.light} name={theme.name} />
                </div>
                <div className="space-y-1 px-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{theme.name}</span>
                    <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
                      <Heart className="size-3" />
                      {theme.likeCount}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    by {theme.author.name} · {formatDate(theme.publishedAt)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
      <SiteFooterEn />
    </div>
  );
}
