import { SITE_URL } from "@/lib/site";
import { createLogger } from "@/lib/logger";
import { sitemapPair, staticSitemapRoutes } from "@/lib/sitemap-routes";
import { listPublishedThemeSummaries } from "@/lib/theme-service";
import { defaultPresets } from "@/utils/theme-presets";
import type { MetadataRoute } from "next";

const logger = createLogger("sitemap");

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
      // 42 套内置预设是核心目录页；中英文各一条，并互相声明 hreflang。
      ...Object.keys(defaultPresets).flatMap((slug) =>
        sitemapPair(baseUrl, `/themes/${slug}`, `/en/themes/${slug}`, "monthly", 0.6)
      ),
      ...publicThemes.flatMap((item) =>
        sitemapPair(
          baseUrl,
          `/themes/${item.themeId}`,
          `/en/themes/${item.themeId}`,
          "weekly",
          0.7
        ).map((entry) => ({ ...entry, lastModified: item.updatedAt }))
      ),
    ];
  } catch (error) {
    // 数据库短暂不可用不能连静态页面入口也一起拿掉。
    logger.error("公开主题查询失败，退回静态路由", { error: error instanceof Error ? error.message : String(error) });
    return staticRoutes;
  }
}
