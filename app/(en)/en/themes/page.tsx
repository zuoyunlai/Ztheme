import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { ThemesGrid } from "@/components/en/themes-grid";
import { pageMetadata } from "@/lib/seo";
import { defaultPresets } from "@/utils/theme-presets";

const count = Object.keys(defaultPresets).length;

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Theme directory",
  description: `Browse all ${count} built-in Ztheme presets. Each theme ships with light and dark tokens, contrast and CJK checks, and CSS or registry export.`,
  path: "/themes",
});

export default function EnThemesPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-12 md:px-6 md:py-16">
        <div className="max-w-2xl space-y-3">
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">Theme directory</h1>
          <p className="text-muted-foreground text-base leading-relaxed">
            {count} built-in presets. Every theme includes light and dark tokens, a contrast and
            CJK check report, and a CSS or shadcn registry export.
          </p>
        </div>

        <div className="mt-10">
          <ThemesGrid />
        </div>

        <p className="text-muted-foreground mt-12 text-sm">
          Looking for community themes?
          <Link
            href="/en/community"
            className="text-foreground ml-1 font-medium underline underline-offset-4"
          >
            Browse the community
          </Link>
        </p>
      </main>
      <SiteFooterEn />
    </div>
  );
}
