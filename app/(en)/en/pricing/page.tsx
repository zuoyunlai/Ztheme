import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import {
  AI_GENERATE_FREE_LIMIT,
  MAX_FREE_THEMES,
  PRO_PACK_DAYS,
  PRO_PACK_PRICE_CENTS,
} from "@/lib/constants";
import { pageMetadata } from "@/lib/seo";

const price = PRO_PACK_PRICE_CENTS / 100;

const freeFeatures = [
  "Visual editor with live light and dark preview",
  "All built-in theme presets",
  `Up to ${MAX_FREE_THEMES} saved themes`,
  `${AI_GENERATE_FREE_LIMIT} free AI theme generations`,
  "Contrast, rule and CJK checks",
  "CSS variables, Tailwind config and shadcn registry export",
];

const proFeatures = [
  "Everything in Free",
  "Unlimited AI theme generation",
  "Unlimited saved and published themes",
  "Priority support",
];

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "Pricing",
  description: `Ztheme is free to use, including the editor, every preset, contrast and CJK checks, and CSS or registry export. The Pro pack is a ${PRO_PACK_DAYS}-day one-time purchase of ¥${price} with no auto-renewal.`,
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
            Core editing and export are free. The Pro pack is a one-time {PRO_PACK_DAYS}-day
            purchase with no auto-renewal.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-2">
          <section className="bg-card flex flex-col rounded-2xl border p-6">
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

          <section className="border-primary/40 bg-card ring-primary/20 flex flex-col rounded-2xl border-2 p-6 ring-2">
            <h2 className="text-2xl font-semibold">Pro pack</h2>
            <p className="text-muted-foreground mt-1 text-sm">
              One-time purchase, {PRO_PACK_DAYS} days, no auto-renewal.
            </p>
            <p className="mt-6 text-4xl font-bold">
              ¥{price}{" "}
              <span className="text-muted-foreground text-base font-normal">
                / {PRO_PACK_DAYS} days
              </span>
            </p>
            <ul className="mt-6 flex-1 space-y-3 text-sm">
              {proFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="text-primary mt-0.5 size-4 shrink-0" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-8 h-11 w-full">
              <Link href="/pricing">Continue on the Chinese site</Link>
            </Button>
            <p className="text-muted-foreground mt-3 text-xs">
              Checkout is currently handled by Alipay on the Chinese site. Your themes stay
              accessible here.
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
