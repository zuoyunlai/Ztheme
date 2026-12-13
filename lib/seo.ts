import type { Metadata } from "next";

import { HOME_OG_ALT, SITE_NAME, SITE_TITLE_EN } from "@/lib/site";
import { localeAlternates, localizedPath, type SiteLocale } from "@/lib/locale-routes";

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
  locale?: SiteLocale;
  keywords?: string | string[];
  type?: "website" | "article";
  images?: OgImage[];
  robots?: Metadata["robots"];
}

/** 全站默认 OG 图：由 app/(zh)/og/route.tsx 生成。 */
const DEFAULT_OG_IMAGE: OgImage = {
  url: "/og",
  width: 1200,
  height: 630,
  alt: HOME_OG_ALT,
};

/** 英文站默认 OG 图：由 app/(en)/en/og/route.tsx 生成。 */
const DEFAULT_OG_IMAGE_EN: OgImage = {
  url: "/en/og",
  width: 1200,
  height: 630,
  alt: SITE_TITLE_EN,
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
  locale,
  keywords,
  type = "website",
  images,
  robots,
}: PageMetadataInput): Metadata {
  const canonicalPath = locale ? localizedPath(locale, path) : path;
  const resolvedImages = images ?? [locale === "en" ? DEFAULT_OG_IMAGE_EN : DEFAULT_OG_IMAGE];
  const alternates =
    locale !== undefined
      ? (localeAlternates(locale, path) ?? { canonical: canonicalPath })
      : { canonical: canonicalPath };

  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates,
    openGraph: {
      title,
      description,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: locale === "en" ? "en_US" : "zh_CN",
      type,
      images: resolvedImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: resolvedImages.map((image) => image.url),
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

/** 英文主题详情页描述。 */
export function themeSeoDescriptionEn(input: {
  name: string;
  author?: string | null;
  tags?: readonly string[];
}): string {
  const author = input.author?.trim();
  const tags = (input.tags ?? []).filter(Boolean);
  const owner = author ? `shared by ${author}` : "built in";
  const tagText = tags.length > 0 ? `, tagged ${tags.join(", ")}` : "";
  return `${input.name} theme: light and dark color and typography tokens, ${owner}${tagText}. Export CSS variables or a shadcn registry, with contrast, rule and CJK checks included.`;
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
