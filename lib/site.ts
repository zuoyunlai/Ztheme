// 站点身份常量：品牌名与对外地址的唯一来源。
// 部署到正式域名时设 NEXT_PUBLIC_SITE_URL（或 BASE_URL），不要改这个文件。
export const SITE_NAME = "Ztheme";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.BASE_URL?.trim() ||
  "http://localhost:3001";

export const SITE_REPO = "https://github.com/zuoyunlai/Ztheme";

export function absoluteUrl(path = "/"): string {
  return new URL(path, SITE_URL).toString();
}

/**
 * 对外地址是否指向本机。
 *
 * 支付宝的 notify_url / return_url 必须能被外网访问；生产环境落到
 * localhost 意味着「用户能付款、通知永远收不到」。调用方据此拒绝下单。
 */
export function isLocalSiteUrl(): boolean {
  try {
    const host = new URL(SITE_URL).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return true;
  }
}

/**
 * 生产环境站点地址守卫。
 *
 * 返回错误文案；地址合法时返回 null。开发环境不限制，生产环境不允许
 * localhost —— 否则 sitemap、robots、canonical 与 OG 图会整站指向本机。
 * 本地/CI 的生产模式验证可显式传 allowLocal 跳过。
 */
export function siteUrlError(
  siteUrl: string,
  nodeEnv: string | undefined,
  allowLocal = false
): string | null {
  if (nodeEnv !== "production" || allowLocal) return null;
  try {
    const host = new URL(siteUrl).hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
      return `生产环境不允许使用本机站点地址（当前：${siteUrl}）；请设置 NEXT_PUBLIC_SITE_URL，本地验证可设 ZTHEME_ALLOW_LOCAL_SITE_URL=1`;
    }
    return null;
  } catch {
    return `站点地址不是合法 URL：${siteUrl}`;
  }
}

/** 对外联系邮箱（页脚等处使用） */
export const SITE_CONTACT_EMAIL = "zuoyunlai@outlook.com";

/** 浏览器标题与 OG 标题的唯一来源，layout 与 /og 路由共用，改一处全站同步。 */
export const SITE_TITLE = `${SITE_NAME} — 可视化设计系统编辑器`;

export const SITE_DESCRIPTION =
  "用 Ztheme 的可视化编辑器定制配色、排版与细节，为任何 Tailwind + CSS 变量项目生成可落地、可验证的设计系统，对比度、规则与 CJK 判定同源。shadcn/ui 是其最佳拍档之一。";

/**
 * 首页 OG 图文案，与首页 hero 大标题对齐。
 * app/(zh)/og/route.tsx 动态生成时读取，改文案后分享卡片自动同步，无需再手工出图。
 */
export const HOME_OG = {
  title: "定制你的",
  titleAccent: "专属风格",
  subtitle: "可视化设计系统编辑器 · 生成可落地、可验证的主题",
  tag: "Design System Editor",
} as const;

/** 首页 OG 图的 alt 文案，与图上文字保持一致。 */
export const HOME_OG_ALT = `${SITE_NAME} — ${HOME_OG.title}${HOME_OG.titleAccent}`;

/** 英文站标题与描述（/en 根布局与英文 OG 共用）。 */
export const SITE_TITLE_EN = `${SITE_NAME} — Visual Design System Editor`;

export const SITE_DESCRIPTION_EN =
  "Design and ship a verifiable Tailwind + CSS-variable design system with Ztheme's visual editor: colors, typography, radius and shadow, with contrast, rule and CJK checks. Built for shadcn/ui and any Tailwind project.";

export const HOME_OG_EN = {
  title: "Design your",
  titleAccent: "own system",
  subtitle: "Visual design system editor · ship verifiable themes",
  tag: "Design System Editor",
} as const;
