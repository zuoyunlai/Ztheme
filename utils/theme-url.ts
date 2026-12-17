import { SITE_URL } from "@/lib/site";

/**
 * 浏览器端站点 origin：优先配置域名，未配置时回落当前访问地址。
 *
 * 不能用 lib/site 的 SITE_URL 直接回落：客户端构建里它会退化成
 * localhost:3001，分享出去的链接就指向本机了。SSR 场景才用 SITE_URL。
 */
export function siteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin =
    configured || (typeof window !== "undefined" ? window.location.origin : SITE_URL);
  return origin.replace(/\/$/, "");
}

/** 主题详情分享链接。 */
export function themeShareUrl(themeId: string): string {
  return `${siteOrigin()}/themes/${themeId}`;
}

/**
 * 「AI 接入」弹窗该用哪个 slug 拼地址。
 *
 * 背景（2026-11-28 截图实测）：编辑器当前 preset 可能是 "default" 或未发布的草稿，
 * 直接拼进 URL 会给出一个点开就 404 的地址——实测 /r/themes/default、/rules、/card 全是 404。
 * 所以只有出现在公开索引里的 slug 才配出现在地址里，其余一律退化成 <slug> 占位。
 */
export function usablePresetSlug(preset: string | undefined | null, publicSlugs: Set<string> | null): string | null {
  if (!preset || !publicSlugs) return null;
  return publicSlugs.has(preset) ? preset : null;
}
