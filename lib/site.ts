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

/** 对外联系邮箱（页脚等处使用） */
export const SITE_CONTACT_EMAIL = "zuoyunlai@outlook.com";

/** 浏览器标题与 OG 标题的唯一来源，layout 与 opengraph-image 共用，改一处全站同步。 */
export const SITE_TITLE = `${SITE_NAME} — 可视化设计系统编辑器`;

export const SITE_DESCRIPTION =
  "用 Ztheme 的可视化编辑器定制配色、排版与细节，为任何 Tailwind + CSS 变量项目生成可直接落地的设计系统，实时预览并一键导出。shadcn/ui 是其最佳拍档之一。";

/**
 * 首页 OG 图文案，与首页 hero 大标题对齐。
 * app/opengraph-image.tsx 动态生成时读取，改文案后分享卡片自动同步，无需再手工出图。
 */
export const HOME_OG = {
  title: "定制你的",
  titleAccent: "专属风格",
  subtitle: "可视化设计系统编辑器 · 为任何 Tailwind 项目生成可落地的主题",
  tag: "Design System Editor",
} as const;
