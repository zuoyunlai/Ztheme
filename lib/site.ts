// 站点身份常量：品牌名与对外地址的唯一来源。
// 部署到正式域名时设 NEXT_PUBLIC_SITE_URL（或 BASE_URL），不要改这个文件。
export const SITE_NAME = "Ztheme";

const LOCAL_SITE_URL = "http://localhost:3001";

type SiteEnv = Record<string, string | undefined>;

/** 对外站点地址解析顺序：NEXT_PUBLIC_SITE_URL → BASE_URL → 本机默认。 */
export function resolveSiteUrl(env: SiteEnv = process.env): string {
  return env.NEXT_PUBLIC_SITE_URL?.trim() || env.BASE_URL?.trim() || LOCAL_SITE_URL;
}

/** better-auth 的 baseURL：BETTER_AUTH_URL 优先，其余与站点地址同一套解析。 */
export function resolveAuthBaseUrl(env: SiteEnv = process.env): string {
  return env.BETTER_AUTH_URL?.trim() || resolveSiteUrl(env);
}

/** 把配置值规范成 origin；不是合法 URL 时返回 null。 */
function toOrigin(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

// 开发期把本机常见入口都放行，避免换端口/换 localhost 与 127.0.0.1 就登录失败。
// 3100 是 package.json 里 `npm run dev` 的默认端口；不放进来的话，本地按默认命令
// 启动后访问 http://localhost:3100 会被 better-auth 判为不受信任的来源而无法登录。
const DEV_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:3100",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  "http://127.0.0.1:3100",
  "http://[::1]:3000",
  "http://[::1]:3001",
  "http://[::1]:3100",
];

/**
 * 受信任的站点 origin 集合。
 *
 * better-auth 的 trustedOrigins、OAuth 同意 POST、theme-access 签发共用这一份，
 * 避免只配 NEXT_PUBLIC_SITE_URL 或追加 AUTH_TRUSTED_ORIGINS 时各处判定分叉。
 * AUTH_TRUSTED_ORIGINS 用逗号分隔，例如
 * AUTH_TRUSTED_ORIGINS="https://ztheme.example.com,https://www.ztheme.example.com"。
 */
export function resolveTrustedOrigins(env: SiteEnv = process.env): string[] {
  const origins = new Set<string>();
  const add = (value: string | undefined) => {
    const origin = toOrigin(value);
    if (origin) origins.add(origin);
  };

  add(resolveSiteUrl(env));
  add(env.BETTER_AUTH_URL);

  if (env.NODE_ENV !== "production") {
    for (const origin of DEV_ORIGINS) origins.add(origin);
  }

  for (const value of (env.AUTH_TRUSTED_ORIGINS ?? "").split(",")) add(value);

  return [...origins];
}

/**
 * 写操作的同源校验：要求浏览器带上 Origin，且命中本站 origin 或受信任来源。
 *
 * 缺 Origin 直接拒绝（非浏览器请求不能绕过）；用于 /api/theme-access 签发与撤销。
 */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set<string>([new URL(request.url).origin, ...resolveTrustedOrigins()]);
  return allowed.has(origin);
}

export const SITE_URL = resolveSiteUrl();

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
  "Ztheme 是 AI 编程时代可验证的主题层：用可视化编辑器定制配色、排版与细节，为任何 Tailwind + CSS 变量项目生成可落地、可验证的设计系统，对比度、规则与 CJK 判定同源——设计时生成，提交前验收，升级时不跑偏。shadcn/ui 是其最佳拍档之一。";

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
  "Ztheme is the verifiable theme layer for the AI coding era: generate in the editor, verify before you ship, and keep upgrades from drifting. Customize colors, typography, radius and shadow for any Tailwind + CSS-variable project, with contrast, rule and CJK checks. Built for shadcn/ui and any Tailwind project.";

export const HOME_OG_EN = {
  title: "Design your",
  titleAccent: "own system",
  subtitle: "Visual design system editor · ship verifiable themes",
  tag: "Design System Editor",
} as const;
