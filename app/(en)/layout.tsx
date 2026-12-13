import type { Metadata, Viewport } from "next";

import { RootShell } from "@/components/root-shell";
import { SITE_ROBOTS, verificationMetadata } from "@/lib/seo";
import {
  SITE_DESCRIPTION_EN,
  SITE_NAME,
  SITE_TITLE_EN,
  SITE_URL,
} from "@/lib/site";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE_EN,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION_EN,
  keywords:
    "design system editor, shadcn theme generator, tailwind theme, css variables, design tokens, shadcn/ui, theme editor, visual editor, react components",
  authors: [{ name: SITE_NAME }],
  openGraph: {
    title: SITE_TITLE_EN,
    description: SITE_DESCRIPTION_EN,
    url: "/en",
    siteName: SITE_NAME,
    locale: "en_US",
    type: "website",
    images: [{ url: "/en/og", width: 1200, height: 630, alt: SITE_TITLE_EN }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE_EN,
    description: SITE_DESCRIPTION_EN,
    images: ["/en/og"],
  },
  robots: SITE_ROBOTS,
  verification: verificationMetadata(process.env),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1.0,
};

export default function EnRootLayout({ children }: { children: React.ReactNode }) {
  return <RootShell lang="en">{children}</RootShell>;
}
