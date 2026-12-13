import { SITE_URL } from "@/lib/site";
import { staticSitemapRoutes } from "@/lib/sitemap-routes";
import { listPublishedThemeSummaries } from "@/lib/theme-service";
import { defaultPresets } from "@/utils/theme-presets";
import type { MetadataRoute } from "next";

// 公开主题随发布/取消发布变化，不能在构建期固化；构建也不应依赖业务数据库。
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL;
  const staticRoutes = staticSitemapRoutes(baseUrl);

  try {
    // 与 getPublicTheme 同一口径：只有 community_theme 中已发布的主题才可匿名读取。
    const publicThemes = await listPublishedThemeSummaries();

    return [
      ...staticRoutes,
      // 42 套内置预设是核心目录页；此前只列社区主题，导致它们完全不可发现。
      ...Object.keys(defaultPresets).map((slug) => ({
        url: `${baseUrl}/themes/${slug}`,
        changeFrequency: "monthly" as const,
        priority: 0.6,
      })),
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
