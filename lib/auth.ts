import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/db";
import * as schema from "@/db/schema";

// better-auth 需要知道自己的对外地址，否则会退回 http://localhost:3000 去校验
// 请求的 Origin，浏览器端口一变就报 "Invalid origin"。
const baseURL =
  process.env.BETTER_AUTH_URL ?? process.env.BASE_URL ?? "http://localhost:3001";

// 开发期把本机常见入口都放行，避免换端口/换 localhost 与 127.0.0.1 就登录失败。
const devOrigins =
  process.env.NODE_ENV === "production"
    ? []
    : [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "http://[::1]:3000",
        "http://[::1]:3001",
      ];

// 部署到自定义域名时用逗号分隔追加，例如
// AUTH_TRUSTED_ORIGINS="https://ztheme.example.com,https://www.ztheme.example.com"
const extraOrigins = (process.env.AUTH_TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  baseURL,
  trustedOrigins: Array.from(new Set([baseURL, ...devOrigins, ...extraOrigins])),
  // 邮箱密码登录：自托管 / 本地开发没有 OAuth 凭据时也能注册登录。
  // 不依赖邮件服务（不要求邮箱验证），因此部署到公网前请自行加验证或关闭该开关。
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    },
  },
});
