import type { MetadataRoute } from "next";

/**
 * 静态入口的 sitemap 条目。
 *
 * 不写 lastModified：这些页面的内容不随请求变化，每次生成新时间会让
 * 搜索引擎判定 lastmod 不可信；真正有更新时间的数据（社区主题）单独给。
 */
export function staticSitemapRoutes(baseUrl: string): MetadataRoute.Sitemap {
  return [
    { url: baseUrl, changeFrequency: "weekly", priority: 1 },
    { url: `${baseUrl}/themes`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${baseUrl}/ai`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${baseUrl}/community`, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/figma`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${baseUrl}/extract`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${baseUrl}/pricing`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${baseUrl}/cli`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
