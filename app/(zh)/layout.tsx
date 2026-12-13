import type { Metadata, Viewport } from "next";

import { RootShell } from "@/components/root-shell";
import { SITE_ROBOTS, verificationMetadata } from "@/lib/seo";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL, HOME_OG_ALT } from "@/lib/site";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords:
    "design system editor, theme editor, theme generator, tailwind theme, css variables, design tokens, shadcn, ui, components, react, tailwind, visual editor, web development, frontend, UI components, React components, Tailwind CSS, shadcn/ui themes",
  authors: [{ name: SITE_NAME }],
  // 不显式设置 images：由 app/(zh)/og/route.tsx 生成 /og，
  // 文案取自 lib/site，改文案后分享卡片自动同步。
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    siteName: SITE_NAME,
    locale: "zh_CN",
    type: "website",
    images: [{ url: "/og", width: 1200, height: 630, alt: HOME_OG_ALT }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og"],
  },
  robots: SITE_ROBOTS,
  verification: verificationMetadata(process.env),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1.0,
};

export default function ZhRootLayout({ children }: { children: React.ReactNode }) {
  return <RootShell lang="zh-CN">{children}</RootShell>;
}
