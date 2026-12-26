import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { SiteFooterEn } from "@/components/en/site-footer";
import { SiteHeaderEn } from "@/components/en/site-header";
import { Button } from "@/components/ui/button";
import { CLI_VERSION } from "@/lib/cli-version";
import { pageMetadata } from "@/lib/seo";
import { SITE_REPO } from "@/lib/site";

const commands = [
  {
    title: "Pull a theme",
    body: "Write CSS, a lock file and AGENTS.md so later checks have a baseline.",
    command: `npx ztheme-cli@${CLI_VERSION} init modern-minimal --dir .`,
  },
  {
    title: "Check for drift",
    body: "Run the same contrast and rule checks as the site against a project stylesheet.",
    command: `npx ztheme-cli@${CLI_VERSION} check --file app/globals.css --rules modern-minimal --strict`,
  },
  {
    title: "Audit a codebase",
    body: "Find hard-coded colors, missing semantic tokens and scene contract violations.",
    command: `npx ztheme-cli@${CLI_VERSION} audit --json`,
  },
];

export const metadata: Metadata = pageMetadata({
  locale: "en",
  title: "ztheme CLI",
  description:
    "Pull a theme contract, check design drift, generate AGENTS.md and wire contrast and scene rules into CI with the ztheme CLI.",
  path: "/cli",
});

export default function EnCliPage() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SiteHeaderEn />
      <main className="container mx-auto flex-1 px-4 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-primary text-xs font-semibold tracking-[0.2em] uppercase">CLI</p>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-balance md:text-6xl">
            Keep the design system honest in CI.
          </h1>
          <p className="text-muted-foreground mx-auto mt-5 max-w-2xl text-lg leading-relaxed">
            The ztheme CLI uses the same contract as the site. Pull a theme, check for token drift,
            scan a codebase for hard-coded values, and fail the build when the design system
            regresses.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="rounded-[var(--radius-cta)] px-8">
              <a
                href="https://www.npmjs.com/package/ztheme-cli"
                target="_blank"
                rel="noopener noreferrer"
              >
                Install from npm
                <ArrowRight className="ml-2 size-4" />
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-[var(--radius-cta)] px-8">
              <a href={`${SITE_REPO}/tree/main/cli`} target="_blank" rel="noopener noreferrer">
                Read the source
              </a>
            </Button>
          </div>
        </div>

        <div className="mx-auto mt-14 grid max-w-5xl gap-4 md:grid-cols-3">
          {commands.map((item) => (
            <div key={item.title} className="bg-card flex flex-col rounded-xl border-[length:var(--border-width)] p-5">
              <h2 className="font-semibold">{item.title}</h2>
              <p className="text-muted-foreground mt-2 flex-1 text-sm leading-relaxed">
                {item.body}
              </p>
              <pre className="bg-muted mt-4 overflow-x-auto rounded-lg p-3 text-xs">
                <code>{item.command}</code>
              </pre>
            </div>
          ))}
        </div>

        <p className="text-muted-foreground mx-auto mt-10 max-w-2xl text-center text-sm">
          Prefer the browser?{" "}
          <Link href="/editor/theme" className="text-foreground font-medium underline underline-offset-4">
            Open the editor
          </Link>{" "}
          (Chinese UI) and export the same tokens.
        </p>
      </main>
      <SiteFooterEn />
    </div>
  );
}
