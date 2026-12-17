/**
 * 缓存响应头的唯一来源。
 *
 * 路由不再手写 cache-control 字符串：公开/私有策略集中在这里，避免新端点
 * 误把用户主题写成 CDN 可缓存，也避免大小写与 nosniff 口径漂移。
 */
export const NO_STORE = "no-store";
export const PRIVATE_NO_STORE = "private, no-store";
export const IMMUTABLE_PUBLIC_CACHE = "public, max-age=31536000, immutable";

export interface PublicCacheOptions {
  sharedMaxAgeSeconds?: number;
  staleWhileRevalidateSeconds?: number;
}

export function publicCacheControl(
  maxAgeSeconds: number,
  options: PublicCacheOptions = {}
): string {
  const { sharedMaxAgeSeconds, staleWhileRevalidateSeconds } = options;
  const parts = ["public", `max-age=${maxAgeSeconds}`];
  if (sharedMaxAgeSeconds !== undefined) parts.push(`s-maxage=${sharedMaxAgeSeconds}`);
  if (staleWhileRevalidateSeconds !== undefined) {
    parts.push(`stale-while-revalidate=${staleWhileRevalidateSeconds}`);
  }
  return parts.join(", ");
}

export const PUBLIC_CACHE_1H = publicCacheControl(3600);

/** 公开只读端点通用头：默认带 nosniff。 */
export function publicCacheHeaders(
  maxAgeSeconds: number,
  options: PublicCacheOptions & { nosniff?: boolean } = {}
): Record<string, string> {
  const { nosniff = true, ...cacheOptions } = options;
  return {
    "cache-control": publicCacheControl(maxAgeSeconds, cacheOptions),
    ...(nosniff ? { "x-content-type-options": "nosniff" } : {}),
  };
}

export const NO_STORE_HEADERS = { "cache-control": NO_STORE } as const;
export const PRIVATE_NO_STORE_HEADERS = { "cache-control": PRIVATE_NO_STORE } as const;

/** 主题子路由：内置预设公开缓存 1 小时，用户/社区主题一律私有不可缓存。 */
export function themeCacheHeaders(builtIn: boolean): Record<string, string> {
  return { "cache-control": builtIn ? PUBLIC_CACHE_1H : PRIVATE_NO_STORE };
}
