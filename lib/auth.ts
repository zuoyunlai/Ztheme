import { betterAuth } from "better-auth";
import { captcha } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "@better-auth/core/error";
import { createAuthMiddleware } from "@better-auth/core/api";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { getPasswordSignupPolicy } from "@/lib/auth-signup";
import { captchaConfigFromEnv } from "@/lib/captcha";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { isInviteCodeValid, isInviteRequired } from "@/lib/invite";
import { requireAuthSecret, resolveAuthSecret } from "@/lib/signing-secret";
import { SITE_URL } from "@/lib/site";

// better-auth 需要知道自己的对外地址，否则会退回 http://localhost:3000 去校验
// 请求的 Origin，浏览器端口一变就报 "Invalid origin"。
// 显式设置 BETTER_AUTH_URL 时以它为准；否则跟随站点地址（NEXT_PUBLIC_SITE_URL / BASE_URL），
// 不再悄悄退回 localhost——自托管最常见的误配就是「只改了站点地址」。
const baseURL = (process.env.BETTER_AUTH_URL?.trim() || SITE_URL).replace(/\/$/, "");

// 构建/开发/测试阶段只需要一个占位密钥让模块可加载；生产运行时由
// instrumentation 的环境体检做 fatal 守卫，且这里会显式 requireAuthSecret()
// 抛错，绝不再回落到 better-auth 自己的 BETTER_AUTH_SECRET 读取（那正是密钥分叉的来源）。
const NON_PRODUCTION_AUTH_SECRET =
  "ztheme-non-production-placeholder-secret-do-not-use";
const authSecret =
  resolveAuthSecret() ??
  (process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build"
    ? requireAuthSecret()
    : NON_PRODUCTION_AUTH_SECRET);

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

/**
 * better-auth 的可信 IP 解析。
 *
 * 它自己有一套限流（/sign-in、/sign-up、/change-password 默认 10 秒 3 次）。
 * 取不到可信 IP 时键会退化成常量 `no-trusted-ip`——**全站共用一个桶**，
 * 任意一个人 10 秒发 3 次登录就能让所有用户 429。
 *
 * 这里与自研限流保持同一套头顺序（x-real-ip 优先），并支持用
 * TRUSTED_PROXY_CIDRS 声明可信代理网段（反代把客户端地址追加在右侧时用）。
 */
const ipAddressHeaders = (process.env.TRUSTED_IP_HEADERS ?? "x-real-ip,x-forwarded-for")
  .split(",")
  .map((header) => header.trim())
  .filter(Boolean);
const trustedProxies = (process.env.TRUSTED_PROXY_CIDRS ?? "")
  .split(",")
  .map((cidr) => cidr.trim())
  .filter(Boolean);

const emailConfigured = isEmailConfigured();
const signupPolicy = getPasswordSignupPolicy();

if (
  process.env.NODE_ENV === "production" &&
  process.env.AUTH_ALLOW_PASSWORD_SIGNUP === "1" &&
  !emailConfigured
) {
  console.warn(
    "[auth] AUTH_ALLOW_PASSWORD_SIGNUP=1 但未配置 AUTH_EMAIL_WEBHOOK_URL：已关闭邮箱密码注册（已有账号仍可登录）"
  );
}

const captchaConfig = captchaConfigFromEnv();
if (process.env.AUTH_CAPTCHA_PROVIDER && !captchaConfig) {
  console.warn("[auth] AUTH_CAPTCHA_PROVIDER 已设置但缺少 secret，CAPTCHA 未启用");
}
const captchaPlugin = captchaConfig
  ? captchaConfig.provider === "turnstile"
    ? captcha({
        provider: "cloudflare-turnstile",
        secretKey: captchaConfig.secretKey,
        endpoints: ["/sign-up/email"],
        expectedAction: captchaConfig.expectedAction,
        ...(captchaConfig.allowedHostnames
          ? { allowedHostnames: captchaConfig.allowedHostnames }
          : {}),
      })
    : captcha({
        provider: "hcaptcha",
        secretKey: captchaConfig.secretKey,
        siteKey: captchaConfig.siteKey,
        endpoints: ["/sign-up/email"],
      })
  : null;

// 只为「确实配置了凭据」的 provider 注册社交登录：
// 空 clientId/clientSecret 会让 better-auth 每个请求都告警，并在登录弹窗里
// 暴露一个点了必然失败的入口。弹窗是否显示按钮由 RootShell 用同一判定下发。
const googleOAuthConfigured = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);
const githubOAuthConfigured = Boolean(
  process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
);
const socialProviders = {
  ...(googleOAuthConfigured
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : {}),
  ...(githubOAuthConfigured
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID as string,
          clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
        },
      }
    : {}),
};

const inviteRequired = isInviteRequired();
const inviteHook = inviteRequired
  ? {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        if (!isInviteCodeValid(body.inviteCode)) {
          throw new APIError("FORBIDDEN", { message: "邀请码无效" });
        }
        // 不把邀请码写进用户记录。
        delete body.inviteCode;
      }),
    }
  : undefined;

// 只有声明了可信代理网段，才允许从请求头取客户端 IP。
// better-auth 在未配置 trustedProxies 时会把单值 x-real-ip 当成真实地址，
// 攻击者每次伪造一个新值就能绕开登录/注册限流（每桶 3 次 → 不限次数）。
// 没有可信代理时宁可关掉 IP 追踪：限流键退化为共享桶（最多误伤，不能绕过）。
const trustProxyHeaders = trustedProxies.length > 0;
if (process.env.NODE_ENV === "production" && !trustProxyHeaders) {
  console.warn(
    "[auth] 未配置 TRUSTED_PROXY_CIDRS：已禁用 IP 追踪以防伪造 X-Real-IP 绕过登录限流；" +
      "生产环境请在可信反代后设置该变量（逗号分隔的 CIDR）。"
  );
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  baseURL,
  secret: authSecret,
  trustedOrigins: Array.from(new Set([baseURL, ...devOrigins, ...extraOrigins])),
  // 邮箱密码登录：已有账号始终可登录；注册策略见 lib/auth-signup.ts。
  // 生产默认关闭注册；显式开启时必须配置邮件 webhook，并强制邮箱验证。
  emailAndPassword: {
    enabled: true,
    disableSignUp: !signupPolicy.enabled,
    requireEmailVerification: signupPolicy.requireEmailVerification,
  },
  emailVerification: {
    sendOnSignUp: signupPolicy.requireEmailVerification,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "验证你的 Ztheme 邮箱",
        text: "点击链接验证邮箱（1 小时内有效）：\n" + url,
        html:
          '<p>点击下面的链接验证邮箱（1 小时内有效）：</p><p><a href="' +
          url +
          '">验证邮箱</a></p>',
      });
    },
  },
  // 注册按 IP 限流：5 次/分钟（比 better-auth 默认 10 秒 3 次更严）。
  // 只在生产开启，避免本地开发反复注册被误伤。
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    window: 60,
    max: 30,
    customRules: {
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  plugins: captchaPlugin ? [captchaPlugin] : [],
  hooks: inviteHook,
  advanced: trustProxyHeaders
    ? {
        ipAddress: {
          ipAddressHeaders,
          trustedProxies,
        },
      }
    : {
        ipAddress: {
          disableIpTracking: true,
        },
      },
  socialProviders,
});
