import { Metadata } from "next";

import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "把你的 Ztheme 主题应用到 Shadcncraft Figma UI Kit | 专业设计系统",
  description:
    "用 Shadcncraft 的高级 UI Kit 把 Ztheme 主题落成 Figma 设计稿：51 个组件、44 个区块、深色模式与 1500+ 图标，面向 shadcn/ui 主题的专业设计系统。",
  keywords:
    "figma ui kit, shadcn ui figma, Ztheme themes, figma design system, ui components figma, design tokens figma, figma plugin, shadcncraft, figma templates, design system integration",
  authors: [{ name: "Ztheme Team" }],
  openGraph: {
    title: "把你的 Ztheme 主题应用到 Shadcncraft Figma UI Kit",
    description:
      "包含 51 个组件、44 个区块的专业 Figma UI Kit，可与 Ztheme 主题无缝衔接。",
    url: `${SITE_URL}/figma`,
    siteName: "Ztheme",
    images: [
      {
        url: `${SITE_URL}/figma-onboarding/shadcraft-preview.jpg`,
        width: 1200,
        height: 630,
        alt: "Shadcncraft Figma UI Kit 预览",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "把你的 Ztheme 主题应用到 Shadcncraft Figma UI Kit",
    description: "包含 51 个组件、44 个区块的专业 Figma UI Kit，可与 Ztheme 主题无缝衔接。",
    images: [`${SITE_URL}/figma-onboarding/shadcraft-preview.jpg`],
  },
  robots: "index, follow",
  alternates: {
    canonical: `${SITE_URL}/figma`,
  },
};

export default function FigmaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
