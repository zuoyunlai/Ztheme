import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Download, Palette, ShieldCheck, Terminal } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { ThemePreview } from "@/components/theme-preview";
import { Button } from "@/components/ui/button";
import { serializeJsonLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";
import { organizationJsonLd, websiteJsonLd } from "@/lib/structured-data";
import { SITE_DESCRIPTION_EN } from "@/lib/site";
import type { ThemeStyleProps } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Visual design system editor for Tailwind & shadcn/ui",
  description: SITE_DESCRIPTION_EN,
  path: "/",
});

const featuredThemes = Object.entries(defaultPresets)
  .slice(0, 6)
  .map(([slug, preset]) => ({
    slug,
    name: preset.label ?? slug,
    styles: preset.styles.light as ThemeStyleProps,
  }));

const features = [
  {
    icon: Palette,
    title: "Visual token editing",
    body: "Tune color, type, radius and shadow with a live preview across light and dark modes.",
  },
  {
    icon: ShieldCheck,
    title: "Checked, not guessed",
    body: "Contrast, rule and CJK checks come from the same contract used by the CLI and audit pages.",
  },
  {
    icon: Download,
    title: "Ship the output",
    body: "Export CSS variables, a Tailwind config or a shadcn registry entry.",
  },
  {
    icon: Terminal,
    title: "Catch drift in CI",
    body: "ztheme-cli compares a project against the theme contract and reports token drift.",
  },
];

const highlights = [
  "42 built-in themes",
  "Light and dark tokens",
  "Contrast and CJK checks",
  "CSS variables and registry export",
];

export default function EnHomePage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd([organizationJsonLd(), websiteJsonLd("en")]),
        }}
      />
      <SiteHeaderEn />

      <main className="flex-1">
        <section className="relative isolate overflow-hidden px-4 pt-20 pb-16 md:px-6 md:pt-28 md:pb-24">
          <div className="bg-primary/10 absolute top-0 left-1/2 -z-10 size-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
          <div className="container mx-auto max-w-4xl text-center">
            <p className="text-primary text-xs font-semibold tracking-[0.2em] uppercase">
              Design System Editor
            </p>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl md:text-7xl">
              Design tokens you can see, check, and ship.
            </h1>
            <p className="text-muted-foreground mx-auto mt-6 max-w-2xl text-lg leading-relaxed md:text-xl">
              Ztheme is a visual design system editor for Tailwind CSS and shadcn/ui. Tune colors,
              typography, radius and shadow with live preview, then export CSS variables or a
              registry entry that already passes contrast and rule checks.
            </p>
            <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Button asChild size="lg" className="h-12 min-w-[190px] rounded-[var(--radius-cta)] px-8 text-base">
                <Link href="/editor/theme">
                  Open the editor
                  <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 min-w-[190px] rounded-[var(--radius-cta)] px-8 text-base"
              >
                <Link href="/en/themes">Browse themes</Link>
              </Button>
            </div>
            <p className="text-muted-foreground mt-4 text-xs">
              The editor UI is currently in Chinese. Themes, tokens and exports are
              language-neutral.
            </p>
            <ul className="text-muted-foreground mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm">
              {highlights.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="text-primary size-4" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-y-[length:var(--border-width)] bg-muted/30 px-4 py-16 md:px-6 md:py-20">
          <div className="container mx-auto">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl space-y-3">
                <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
                  Everything the theme needs, in one place
                </h2>
                <p className="text-muted-foreground">
                  Edit the tokens developers actually consume, and keep the design and code
                  contracts aligned.
                </p>
              </div>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((feature) => (
                <div key={feature.title} className="bg-background rounded-xl border-[length:var(--border-width)] p-5">
                  <feature.icon className="text-primary size-5" />
                  <h3 className="mt-4 font-semibold">{feature.title}</h3>
                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {feature.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 py-16 md:px-6 md:py-20">
          <div className="container mx-auto">
            <div className="flex items-end justify-between gap-4">
              <div className="space-y-2">
                <h2 className="text-3xl font-bold tracking-tight md:text-4xl">Start from a theme</h2>
                <p className="text-muted-foreground">
                  Every built-in theme ships with light and dark tokens and a published check
                  report.
                </p>
              </div>
              <Link
                href="/en/themes"
                className="text-primary hidden text-sm font-medium hover:underline sm:block"
              >
                All themes
              </Link>
            </div>
            <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-5">
              {featuredThemes.map((theme) => (
                <Link key={theme.slug} href={`/en/themes/${theme.slug}`} className="group space-y-2">
                  <div className="relative h-36 overflow-hidden rounded-xl border-[length:var(--border-width)] shadow-sm transition-all group-hover:border-foreground/20 group-hover:shadow-md">
                    <ThemePreview styles={theme.styles} name={theme.name} />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-1 text-sm">
                    <span className="truncate font-medium">{theme.name}</span>
                    <span className="text-muted-foreground shrink-0 text-xs">{theme.slug}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 pb-20 md:px-6 md:pb-28">
          <div className="container mx-auto">
            <div className="bg-foreground text-background rounded-xl px-6 py-12 text-center md:px-12">
              <h2 className="text-3xl font-bold tracking-tight md:text-4xl">
                Build the theme once. Keep it honest.
              </h2>
              <p className="text-background/70 mx-auto mt-4 max-w-2xl">
                Use the editor for the visual work, the audit pages for evidence, and the CLI to
                keep production code from drifting.
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Button asChild size="lg" variant="secondary" className="rounded-[var(--radius-cta)] px-8">
                  <Link href="/editor/theme">Open the editor</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="rounded-[var(--radius-cta)] border-background/30 text-background hover:bg-background/10 px-8"
                >
                  <Link href="/en/cli">Explore the CLI</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooterEn />
    </div>
  );
}
