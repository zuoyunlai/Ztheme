import { db } from "@/db";
import { communityTheme, theme } from "@/db/schema";
import { SITE_URL } from "@/lib/site";
import { desc, eq } from "drizzle-orm";
import type { MetadataRoute } from "next";

// 公开主题随发布/取消发布变化，不能在构建期固化；构建也不应依赖业务数据库。
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL;
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    {
      url: `${baseUrl}/editor/theme`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    { url: `${baseUrl}/ai`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.8 },
    {
      url: `${baseUrl}/pricing`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/community`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/figma`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/cli`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/extract`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];

  try {
    // 与 getPublicTheme 同一口径：只有 community_theme 中已发布的主题才可匿名读取。
    const publicThemes = await db
      .select({ themeId: theme.id, updatedAt: theme.updatedAt })
      .from(theme)
      .innerJoin(communityTheme, eq(communityTheme.themeId, theme.id))
      .orderBy(desc(communityTheme.publishedAt));

    return [
      ...staticRoutes,
      ...publicThemes.map((item) => ({
        url: `${baseUrl}/themes/${item.themeId}`,
        lastModified: item.updatedAt,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })),
    ];
  } catch (error) {
    // 数据库短暂不可用不能连静态页面入口也一起拿掉。
    console.error("[sitemap] 公开主题查询失败，退回静态路由：", error);
    return staticRoutes;
  }
}
