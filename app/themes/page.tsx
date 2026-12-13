import type { Metadata } from "next";
import Link from "next/link";

import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { ThemePreview } from "@/components/theme-preview";
import type { ThemeStyleProps } from "@/types/theme";
import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";

const presetEntries = Object.entries(defaultPresets).map(([slug, preset]) => ({
  slug,
  name: presetDisplayName(slug, preset.label),
  styles: preset.styles.light as ThemeStyleProps,
}));
const presetCount = presetEntries.length;

const description = `浏览 Ztheme 的 ${presetCount} 套内置主题预设，按配色与排版快速挑选，并查看每套主题的对比度与 CJK 校验结果。`;

export const metadata: Metadata = {
  title: "主题目录 - Ztheme",
  description,
  alternates: { canonical: "/themes" },
  openGraph: {
    title: "主题目录 - Ztheme",
    description,
    url: "/themes",
    type: "website",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Ztheme — 定制你的专属风格" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "主题目录 - Ztheme",
    description,
    images: ["/opengraph-image"],
  },
};

export default function ThemesDirectoryPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="container mx-auto flex-1 px-4 py-12 md:px-6 md:py-16">
        <div className="max-w-2xl space-y-3">
          <h1 className="text-3xl font-bold tracking-tight md:text-5xl">主题目录</h1>
          <p className="text-muted-foreground text-base leading-relaxed">
            Ztheme 的 {presetCount} 套内置主题预设。每套都带对比度、规则与 CJK 判定，
            选中即可进入编辑器继续调整，或查看对应的检查报告。
          </p>
        </div>

        <div className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5 gap-y-8">
          {presetEntries.map(({ slug, name, styles }) => (
            <Link key={slug} href={`/themes/${slug}`} className="group space-y-2">
              <div className="relative h-40 w-full overflow-hidden rounded-xl border shadow-sm transition-all duration-200 group-hover:border-foreground/20 group-hover:shadow-md">
                <ThemePreview
                  styles={styles}
                  name={name}
                  className="transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="truncate text-sm font-medium">{name}</span>
                <span className="text-muted-foreground shrink-0 text-xs">{slug}</span>
              </div>
            </Link>
          ))}
        </div>

        <p className="text-muted-foreground mt-12 text-sm">
          想看社区作品？
          <Link href="/community" className="text-foreground ml-1 font-medium underline underline-offset-4">
            浏览社区主题
          </Link>
        </p>
      </main>
      <Footer />
    </div>
  );
}
