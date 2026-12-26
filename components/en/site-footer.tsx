import Logo from "@/assets/logo.svg";
import Link from "next/link";

import { LanguageLink } from "@/components/language-link";
import { SITE_CONTACT_EMAIL, SITE_REPO } from "@/lib/site";

export function SiteFooterEn() {
  return (
    <footer className="bg-background/95 w-full border-t-[length:var(--border-width)]">
      <div className="container mx-auto flex flex-col gap-8 px-4 py-10 md:px-6 lg:py-14">
        <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-4">
          <div className="col-span-2 max-w-md space-y-4">
            <Link href="/en" className="flex items-center gap-2 font-bold">
              <Logo className="size-6" />
              <span>Ztheme</span>
            </Link>
            <p className="text-muted-foreground text-sm">
              A visual design system editor for Tailwind CSS and shadcn/ui. Tune tokens with live
              preview, verify contrast and rules, then export CSS variables or a registry entry.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold">Product</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/en/themes" className="text-muted-foreground hover:text-foreground">
                  Theme directory
                </Link>
              </li>
              <li>
                <Link href="/en/pricing" className="text-muted-foreground hover:text-foreground">
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/en/ai" className="text-muted-foreground hover:text-foreground">
                  AI themes
                </Link>
              </li>
              <li>
                <Link href="/en/cli" className="text-muted-foreground hover:text-foreground">
                  CLI
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold">Resources</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/en/figma" className="text-muted-foreground hover:text-foreground">
                  Figma kit
                </Link>
              </li>
              <li>
                <Link href="/en/extract" className="text-muted-foreground hover:text-foreground">
                  Extract from a site
                </Link>
              </li>
              <li>
                <a
                  href={SITE_REPO}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${SITE_CONTACT_EMAIL}`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Contact
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-border/40 flex flex-col items-center justify-between gap-3 border-t-[length:var(--border-width)] pt-6 sm:flex-row">
          <div className="text-muted-foreground flex flex-col items-center gap-1 text-xs sm:items-start">
            <p>&copy; {new Date().getFullYear()} 派歌创意设计（东莞）有限公司 · All rights reserved.</p>
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              粤ICP备2026215933号-3
            </a>
          </div>
          <p className="text-muted-foreground flex items-center gap-2 text-xs">
            <Link href="/privacy-policy">Privacy (Chinese)</Link>
            <span aria-hidden>·</span>
            <LanguageLink target="zh-CN" label="中文" />
          </p>
        </div>
      </div>
    </footer>
  );
}
