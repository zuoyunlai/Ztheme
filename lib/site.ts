// 站点身份常量：品牌名与对外地址的唯一来源。
// 部署到正式域名时设 NEXT_PUBLIC_SITE_URL（或 BASE_URL），不要改这个文件。
export const SITE_NAME = "Ztheme";

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  process.env.BASE_URL ??
  "http://localhost:3001";

export const SITE_REPO = "https://github.com/zuoyunlai/Ztheme";

export function absoluteUrl(path = "/"): string {
  return new URL(path, SITE_URL).toString();
}

/** 对外联系邮箱（页脚等处使用） */
export const SITE_CONTACT_EMAIL = "zuoyunlai@outlook.com";
