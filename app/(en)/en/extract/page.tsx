import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Lock, Palette, ShieldCheck } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import { pageMetadata } from "@/lib/seo";

const points = [
  {
    icon: Palette,
    title: "Read the palette",
    body: "Ztheme collects the public CSS variables and colors from a page.",
  },
  {
    icon: ShieldCheck,
    title: "Map to tokens",
    body: "The extracted values are mapped onto the shadcn/ui token set.",
  },
  {
    icon: Lock,
    title: "Keep it safe",
    body: "Only public http(s) pages are fetched; internal and local addresses are rejected.",
  },
];

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Extract a theme from a website",
  description:
    "Enter a public URL and Ztheme extracts its CSS variables and palette, maps them to a shadcn/ui theme, and opens the result in the editor.",
  path: "/extract",
});

export default function EnExtractPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-primary text-xs font-semibold tracking-[0.2em] uppercase">
            Theme extraction
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance md:text-6xl">
            Start from a website you already like.
          </h1>
          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg leading-relaxed">
            Give Ztheme a public URL. It reads the page&apos;s CSS variables and colors, maps them
            to a shadcn/ui theme, and opens the result in the editor for review.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="rounded-[var(--radius-cta)] px-8">
              <Link href="/extract">
                Open the extractor
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-[var(--radius-cta)] px-8">
              <Link href="/en/themes">Browse themes instead</Link>
            </Button>
          </div>
          <p className="text-muted-foreground mt-3 text-xs">
            The extractor form is currently in Chinese. The resulting theme opens in the editor and
            can be exported in any project.
          </p>
        </div>

        <div className="mx-auto mt-14 grid max-w-5xl gap-4 md:grid-cols-3">
          {points.map((point) => (
            <div key={point.title} className="bg-card rounded-xl border-[length:var(--border-width)] p-5">
              <point.icon className="text-primary size-5" />
              <h2 className="mt-4 font-semibold">{point.title}</h2>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{point.body}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooterEn />
    </div>
  );
}
