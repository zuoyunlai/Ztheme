import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Image as ImageIcon, Palette, Wand2 } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import { pageMetadata } from "@/lib/seo";

const steps = [
  {
    icon: ImageIcon,
    title: "Drop an image or describe a look",
    body: "Upload a screenshot, moodboard or product shot, or describe the direction in text.",
  },
  {
    icon: Wand2,
    title: "Let the model draft the theme",
    body: "Ztheme proposes light and dark tokens for color, type, radius and shadow.",
  },
  {
    icon: Palette,
    title: "Refine and export",
    body: "Adjust anything in the editor, run the contrast and CJK checks, then export.",
  },
];

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "AI theme generator",
  description:
    "Turn an image or an idea into a shadcn/ui and Tailwind theme. Ztheme drafts light and dark tokens, previews them live, and exports CSS variables or a registry entry.",
  path: "/ai",
});

export default function EnAiPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-primary text-xs font-semibold tracking-[0.2em] uppercase">
            AI theme generator
          </p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance md:text-6xl">
            From an image to a theme in one draft.
          </h1>
          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg leading-relaxed">
            Upload a reference or describe the mood. Ztheme turns it into a complete theme with
            light and dark tokens, ready to refine and verify in the editor.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="rounded-[var(--radius-cta)] px-8">
              <Link href="/editor/theme">
                Try it in the editor
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-[var(--radius-cta)] px-8">
              <Link href="/ai">Open the AI chat (Chinese)</Link>
            </Button>
          </div>
          <p className="text-muted-foreground mt-3 text-xs">
            The AI chat and editor UI are currently in Chinese. Generated themes and exports are
            language-neutral.
          </p>
        </div>

        <div className="mx-auto mt-14 grid max-w-5xl gap-4 md:grid-cols-3">
          {steps.map((step, index) => (
            <div key={step.title} className="bg-card rounded-xl border-[length:var(--border-width)] p-5">
              <div className="flex items-center gap-2">
                <step.icon className="text-primary size-5" />
                <span className="text-muted-foreground text-xs font-medium">
                  Step {index + 1}
                </span>
              </div>
              <h2 className="mt-4 font-semibold">{step.title}</h2>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooterEn />
    </div>
  );
}
