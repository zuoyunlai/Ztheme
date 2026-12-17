import type { MetadataRoute } from "next";

import { MIRRORED_EXACT } from "./locale-routes";

type SitemapEntry = MetadataRoute.Sitemap[number];
type ChangeFrequency = NonNullable<SitemapEntry["changeFrequency"]>;

/** 根路径保持 origin 原样，其余拼接路径。 */
function joinUrl(baseUrl: string, path: string): string {
  return path === "/" ? baseUrl : `${baseUrl}${path}`;
}

/**
 * 镜像路径的 sitemap 元数据（频率与权重）；路径清单的真源是
 * locale-routes 的 MIRRORED_EXACT，这里只补 sitemap 自己的编排参数。
 */
const STATIC_ROUTE_META: Record<string, { changeFrequency: ChangeFrequency; priority: number }> = {
  "/": { changeFrequency: "weekly", priority: 1 },
  "/themes": { changeFrequency: "weekly", priority: 0.9 },
  "/ai": { changeFrequency: "weekly", priority: 0.8 },
  "/community": { changeFrequency: "daily", priority: 0.8 },
  "/figma": { changeFrequency: "monthly", priority: 0.7 },
  "/extract": { changeFrequency: "monthly", priority: 0.7 },
  "/pricing": { changeFrequency: "weekly", priority: 0.6 },
  "/cli": { changeFrequency: "monthly", priority: 0.6 },
};

// 两份清单必须同步：缺 meta 会静默少一条 sitemap，多余的键说明真源漏了。
const MISSING = [...MIRRORED_EXACT].filter((path) => !(path in STATIC_ROUTE_META));
const EXTRA = Object.keys(STATIC_ROUTE_META).filter((path) => !MIRRORED_EXACT.has(path));
if (MISSING.length || EXTRA.length) {
  throw new Error(
    "镜像路径清单与 sitemap 元数据不同步：" +
      (MISSING.length ? "缺 " + MISSING.join(",") : "") +
      (EXTRA.length ? (MISSING.length ? "；多 " : "多 ") + EXTRA.join(",") : "")
  );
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
  const pairs = [...MIRRORED_EXACT].flatMap((path) => {
    const { changeFrequency, priority } = STATIC_ROUTE_META[path]!;
    const enPath = path === "/" ? "/en" : `/en${path}`;
    return sitemapPair(baseUrl, path, enPath, changeFrequency, priority);
  });
  return [
    ...pairs,
    { url: `${baseUrl}/privacy-policy`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
