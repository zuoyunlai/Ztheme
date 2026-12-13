import type { MetadataRoute } from "next";

type SitemapEntry = MetadataRoute.Sitemap[number];
type ChangeFrequency = NonNullable<SitemapEntry["changeFrequency"]>;

/** 根路径保持 origin 原样，其余拼接路径。 */
function joinUrl(baseUrl: string, path: string): string {
  return path === "/" ? baseUrl : `${baseUrl}${path}`;
}

/**
 * 同一页面的中英文条目，各自带 reciprocal hreflang。
 *
 * sitemap 里两种语言都列一条；只列中文会让英文页缺少独立入口。
 */
export function sitemapPair(
  baseUrl: string,
  zhPath: string,
  enPath: string,
  changeFrequency: ChangeFrequency,
  priority: number
): SitemapEntry[] {
  const zhUrl = joinUrl(baseUrl, zhPath);
  const enUrl = joinUrl(baseUrl, enPath);
  const languages = { "zh-CN": zhUrl, en: enUrl, "x-default": zhUrl };
  return [
    { url: zhUrl, changeFrequency, priority, alternates: { languages } },
    { url: enUrl, changeFrequency, priority, alternates: { languages } },
  ];
}

/**
 * 静态入口的 sitemap 条目。
 *
 * 不写 lastModified：这些页面的内容不随请求变化，每次生成新时间会让
 * 搜索引擎判定 lastmod 不可信；真正有更新时间的数据（社区主题）单独给。
 */
export function staticSitemapRoutes(baseUrl: string): MetadataRoute.Sitemap {
  return [
    ...sitemapPair(baseUrl, "/", "/en", "weekly", 1),
    ...sitemapPair(baseUrl, "/themes", "/en/themes", "weekly", 0.9),
    ...sitemapPair(baseUrl, "/ai", "/en/ai", "weekly", 0.8),
    ...sitemapPair(baseUrl, "/community", "/en/community", "daily", 0.8),
    ...sitemapPair(baseUrl, "/figma", "/en/figma", "monthly", 0.7),
    ...sitemapPair(baseUrl, "/extract", "/en/extract", "monthly", 0.7),
    ...sitemapPair(baseUrl, "/pricing", "/en/pricing", "weekly", 0.6),
    ...sitemapPair(baseUrl, "/cli", "/en/cli", "monthly", 0.6),
    { url: `${baseUrl}/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
