import { Metadata } from "next";

import { pageMetadata } from "@/lib/seo";

const figmaMetadata = pageMetadata({
  title: "把 Ztheme 主题应用到 Shadcncraft Figma UI Kit",
  description:
    "用 Shadcncraft 的高级 UI Kit 把 Ztheme 主题落成 Figma 设计稿：51 个组件、44 个区块、深色模式与 1500+ 图标，面向 shadcn/ui 主题的专业设计系统。",
  path: "/figma",
  locale: "zh-CN",
  keywords:
    "figma ui kit, shadcn ui figma, Ztheme themes, figma design system, ui components figma, design tokens figma, figma plugin, shadcncraft, figma templates, design system integration",
  images: [
    {
      url: "/figma-onboarding/shadcraft-preview.jpg",
      width: 1200,
      height: 630,
      alt: "Shadcncraft Figma UI Kit 预览",
    },
  ],
});

export const metadata: Metadata = {
  ...figmaMetadata,
  authors: [{ name: "Ztheme Team" }],
};

export default function FigmaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
