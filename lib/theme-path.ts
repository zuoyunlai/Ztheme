import { resolveSlug } from "@/utils/preset-lifecycle";

/** 主题 id 是否带 .json 后缀。 */
export function isJsonThemeId(rawId: string): boolean {
  return rawId.endsWith(".json");
}

/** 去掉 .json 并解析别名，得到唯一的主题 id。 */
export function normalizeThemeId(rawId: string): string {
  return resolveSlug(rawId.replace(/\.json$/, ""));
}

/** 主题详情页的 canonical 路径。 */
export function themeCanonicalPath(rawId: string): string {
  return `/themes/${normalizeThemeId(rawId)}`;
}
