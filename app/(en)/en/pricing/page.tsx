import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import { AI_GENERATE_FREE_LIMIT, AI_HELPER_FREE_LIMIT } from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";

const freeFeatures = [
  "Visual editor with live light and dark preview",
  "All built-in theme presets",
  "Unlimited saved and shared themes",
  "Contrast, rule and CJK checks",
  "CSS variables, Tailwind config and shadcn registry export",
  "Command line tool and public HTTP endpoints",
];

const creditFeatures = [
  "Everything in Free",
  `Free AI allowance first: ${AI_GENERATE_FREE_LIMIT} theme generations, plus ${AI_HELPER_FREE_LIMIT} trial per helper AI`,
  "Then 10 credits per theme generation and 5 per web theme extraction",
  "1 credit for each helper AI action: prompt polish, audit explanation, tag suggestions and brand derivation",
  "Credits stack when you buy again; no subscription and no auto-renewal",
];

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Pricing",
  description:
    "Ztheme is free to use, including the editor, presets, checks and exports. AI features start with a free allowance, then use Alipay AI credit packs: 10 credits per theme generation, 5 per web extraction, 1 per helper action.",
  path: "/pricing",
});

export default function EnPricingPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl space-y-4 text-center">
          <h1 className="text-4xl font-bold tracking-tight md:text-6xl">Simple pricing</h1>
          <p className="text-muted-foreground text-lg">
            Core editing, saving, export and checks are free. AI features start with a free
            allowance, then continue with Alipay AI credit packs — one-time purchases with no
            auto-renewal.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-2">
          <section className="bg-card flex flex-col rounded-2xl border-[length:var(--border-width)] p-6">
            <h2 className="text-2xl font-semibold">Free</h2>
            <p className="text-muted-foreground mt-1 text-sm">No credit card required.</p>
            <p className="mt-6 text-4xl font-bold">
              ¥0 <span className="text-muted-foreground text-base font-normal">/ forever</span>
            </p>
            <ul className="mt-6 flex-1 space-y-3 text-sm">
              {freeFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="text-primary mt-0.5 size-4 shrink-0" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-8 h-11 w-full" variant="outline">
              <Link href="/editor/theme">Start editing</Link>
            </Button>
          </section>

          <section className="border-primary/40 bg-card ring-primary/20 flex flex-col rounded-2xl border-[length:var(--border-width-strong)] p-6 ring-2">
            <h2 className="text-2xl font-semibold">AI credit packs</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              Alipay, one-time purchase, credits stack, no auto-renewal.
            </p>
            <ul className="mt-6 flex-1 space-y-3 text-sm">
              {creditFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="text-primary mt-0.5 size-4 shrink-0" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-8 h-11 w-full">
              <Link href="/pricing">View credit packs on the Chinese site</Link>
            </Button>
            <p className="text-muted-foreground mt-3 text-xs">
              Tiers, prices and checkout are shown on the Chinese pricing page and handled by
              Alipay. Your themes stay accessible here.
            </p>
          </section>
        </div>

        <p className="text-muted-foreground mx-auto mt-10 max-w-2xl text-center text-sm">
          The editor UI is currently in Chinese. If you need an English walkthrough before
          purchasing, contact us and we will help.
        </p>
      </main>
      <SiteFooterEn />
    </div>
  );
}
