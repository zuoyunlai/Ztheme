import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import { FIGMA_CONSTANTS } from "@/lib/figma-constants";
import { FIGMA_PREVIEW } from "@/lib/figma-preview";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Bring Ztheme themes into Figma",
  description:
    "Use the Shadcncraft Figma UI kit to turn Ztheme tokens into editable Figma screens, with light and dark modes and a component library built around shadcn/ui.",
  path: "/figma",
  images: [
    {
      url: FIGMA_PREVIEW.src,
      width: FIGMA_PREVIEW.width,
      height: FIGMA_PREVIEW.height,
      alt: "Shadcncraft Figma UI kit preview",
    },
  ],
});

export default function EnFigmaPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-primary text-xs font-semibold tracking-[0.2em] uppercase">
            Figma integration
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance md:text-6xl">
            Take your Ztheme tokens into Figma.
          </h1>
          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg leading-relaxed">
            The Shadcncraft UI kit mirrors the same component language as shadcn/ui. Apply a
            Ztheme palette, work on screens in Figma, and keep design and code aligned.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="rounded-[var(--radius-cta)] px-8">
              <a
                href={FIGMA_CONSTANTS.shadcncraftUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Get Shadcncraft
                <ArrowUpRight className="ml-2 size-4" />
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-[var(--radius-cta)] px-8">
              <Link href="/en/themes">Browse themes</Link>
            </Button>
          </div>
        </div>

        <figure className="mx-auto mt-12 max-w-3xl overflow-hidden rounded-2xl border-[length:var(--border-width)]">
          <Image
            src={FIGMA_PREVIEW.src}
            alt={FIGMA_PREVIEW.alt}
            width={FIGMA_PREVIEW.width}
            height={FIGMA_PREVIEW.height}
            sizes="(min-width: 768px) 768px, 100vw"
            className="h-auto w-full"
            priority
          />
        </figure>

        <div className="mx-auto mt-12 grid max-w-4xl gap-4 sm:grid-cols-3">
          {[
            { title: "Editable screens", body: "Lay out real product screens, not flattened mockups." },
            { title: "Light and dark", body: "Both modes are part of the kit, matching your tokens." },
            { title: "shadcn/ui language", body: "Components follow the same primitives developers use." },
          ].map((item) => (
            <div key={item.title} className="bg-card rounded-xl border-[length:var(--border-width)] p-5">
              <h2 className="font-semibold">{item.title}</h2>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooterEn />
    </div>
  );
}
