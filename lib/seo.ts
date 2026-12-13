import type { Metadata } from "next";

import { SITE_NAME } from "@/lib/site";

export interface OgImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
  keywords?: string | string[];
  type?: "website" | "article";
  images?: OgImage[];
  robots?: Metadata["robots"];
}

/** 全站默认 OG 图：由 app/opengraph-image.tsx 生成。 */
const DEFAULT_OG_IMAGE: OgImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Ztheme — 定制你的专属风格",
};

/** 索引页通用 robots：允许大图预览与完整摘要。 */
export const SITE_ROBOTS: Metadata["robots"] = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
  },
};

/**
 * 统一的页面 metadata：标题、描述、canonical、OG 与 twitter 一次生成。
 *
 * 子页面自定义 openGraph 会整体替换根布局的值，所以这里每次都输出完整对象，
 * 避免 og:url 继承成首页、og:image 丢失。
 */
export function pageMetadata({
  title,
  description,
  path,
  keywords,
  type = "website",
  images = [DEFAULT_OG_IMAGE],
  robots,
}: PageMetadataInput): Metadata {
  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "zh_CN",
      type,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images.map((image) => image.url),
    },
    ...(robots ? { robots } : {}),
  };
}

/** 主题详情页的描述：中文、带作者/标签，并说明校验与导出能力。 */
export function themeSeoDescription(input: {
  name: string;
  author?: string | null;
  tags?: readonly string[];
}): string {
  const author = input.author?.trim();
  const tags = (input.tags ?? []).filter(Boolean);
  const owner = author ? `作者 ${author}` : "内置预设";
  const tagText = tags.length > 0 ? `，标签 ${tags.join("、")}` : "";
  return `${input.name} 主题：亮/暗双模式配色与排版令牌，${owner}${tagText}。提供 CSS 变量与 shadcn registry 导出，并通过对比度、规则与 CJK 校验。`;
}

/** 站点验证 token：未配置时返回 undefined，不输出空标签。 */
export function verificationMetadata(
  env: Record<string, string | undefined>
): Metadata["verification"] | undefined {
  const google = env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = env.BING_SITE_VERIFICATION?.trim();
  if (!google && !bing) return undefined;
  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}
