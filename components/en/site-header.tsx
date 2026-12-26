import GitHubIcon from "@/assets/github.svg";
import Logo from "@/assets/logo.svg";
import Link from "next/link";

import { LanguageLink } from "@/components/language-link";
import { Button } from "@/components/ui/button";
import { SITE_REPO } from "@/lib/site";

const NAV = [
  { href: "/en/themes", label: "Themes" },
  { href: "/en/pricing", label: "Pricing" },
  { href: "/en/ai", label: "AI" },
  { href: "/en/cli", label: "CLI" },
  { href: "/en/figma", label: "Figma" },
  { href: "/en/community", label: "Community" },
] as const;

export function SiteHeaderEn() {
  return (
    <header className="bg-background/90 sticky top-0 z-50 w-full border-b-[length:var(--border-width)] backdrop-blur-lg">
      <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/en" className="flex shrink-0 items-center gap-2 font-bold">
          <Logo className="size-6" title="Ztheme" />
          <span>Ztheme</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-5 text-sm md:flex lg:gap-7">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <LanguageLink
            target="zh-CN"
            label="中文"
            className="text-muted-foreground hover:text-foreground text-sm transition-colors"
          />
          <a
            href={SITE_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Ztheme on GitHub"
          >
            <GitHubIcon className="size-5" />
          </a>
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/editor/theme">Open editor</Link>
          </Button>
        </div>
      </div>

      <div className="border-t-[length:var(--border-width)] md:hidden">
        <nav
          aria-label="Primary"
          className="container mx-auto flex gap-5 overflow-x-auto px-4 py-2 text-sm"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
