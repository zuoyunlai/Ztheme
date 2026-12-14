import { resolveAuthSecret, resolveSigningSecret } from "@/lib/signing-secret";

type EnvLike = Record<string, string | undefined>;

export type EnvIssue = {
  level: "error" | "warn";
  key: string;
  message: string;
};

export type EnvInspection = {
  errors: EnvIssue[];
  warnings: EnvIssue[];
};

/**
 * 启动期环境体检。
 *
 * 目标是让「按 .env.example 部署后悄悄坏掉」变成启动日志里看得见的一行：
 * - 生产必需项缺失 / 仍用 pglite → error
 * - 可选能力（KV、AI、PostHog）缺失 → warn
 *
 * 本函数只负责产出问题清单；生产环境由 instrumentation 在启动时把 error
 * 升级为 fatal（见 instrumentation.ts），开发/测试则只打印，便于先跑起来。
 */
export function inspectEnv(env: EnvLike): EnvInspection {
  const issues: EnvIssue[] = [];
  const isProduction = env.NODE_ENV === "production";

  const add = (level: EnvIssue["level"], key: string, message: string) => {
    issues.push({ level, key, message });
  };

  if (isProduction) {
    if (!env.DATABASE_URL) {
      add("error", "DATABASE_URL", "未配置数据库连接串");
    } else if (env.DATABASE_URL.startsWith("pglite:")) {
      add(
        "error",
        "DATABASE_URL",
        "生产环境不能使用 pglite；请指向真实 Postgres（postgres://…）"
      );
    }

    // 会话与令牌使用不同的优先级：better-auth 认 BETTER_AUTH_SECRET 优先，
    // 令牌认 AUTH_SECRET 优先。两项都要校验，否则「AUTH_SECRET 很强、BETTER 是占位值」
    // 会让体检全绿而会话仍用可猜密钥签名。
    if (!resolveAuthSecret(env)) {
      add(
        "error",
        "BETTER_AUTH_SECRET",
        "未配置可用的会话签名密钥（BETTER_AUTH_SECRET 至少 32 字符且不能是示例值；未设置时回落到 AUTH_SECRET）"
      );
    }
    if (!resolveSigningSecret(env)) {
      add(
        "error",
        "AUTH_SECRET",
        "未配置可用的令牌签名密钥（AUTH_SECRET / BETTER_AUTH_SECRET 至少 32 字符且不能是示例值）"
      );
    }

    // Auth 地址不会自动跟随站点地址：部署时只改 SITE_URL、忘了改示例里的
    // BETTER_AUTH_URL，会让 Origin 校验与 OAuth 回调仍指向 localhost。
    const allowLocal = env.ZTHEME_ALLOW_LOCAL_SITE_URL === "1";
    const authUrl = env.BETTER_AUTH_URL?.trim();
    if (authUrl && !allowLocal) {
      try {
        const host = new URL(authUrl).hostname;
        if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
          add(
            "error",
            "BETTER_AUTH_URL",
            `生产环境不允许使用本机会话地址（当前：${authUrl}）；请改成站点域名或留空让它回落到 NEXT_PUBLIC_SITE_URL`
          );
        }
      } catch {
        add("error", "BETTER_AUTH_URL", `会话地址不是合法 URL：${authUrl}`);
      }
    }

    if (!env.NEXT_PUBLIC_SITE_URL && !env.BASE_URL) {
      const alipayReady = Boolean(
        env.ALIPAY_APP_ID && env.ALIPAY_PRIVATE_KEY && env.ALIPAY_PUBLIC_KEY
      );
      add(
        alipayReady ? "error" : "warn",
        "NEXT_PUBLIC_SITE_URL",
        alipayReady
          ? "支付宝已配置但缺少对外地址：异步通知会被写成 localhost，用户付款后权益不会到账"
          : "未配置对外地址，sitemap/OG/OAuth 的绝对链接会回落到 localhost"
      );
    }
  }

  if (!env.KV_REST_API_URL || !env.KV_REST_API_TOKEN) {
    add(
      "warn",
      "KV_REST_API_URL",
      "未配置 Upstash KV：限流退化为进程内固定窗口（多实例不共享）"
    );
  }

  if (!env.GOOGLE_API_KEY && !env.AI_API_KEY) {
    add("warn", "GOOGLE_API_KEY", "未配置 AI 密钥：主题生成与提示词润色不可用");
  }

  const alipayKeys = ["ALIPAY_APP_ID", "ALIPAY_PRIVATE_KEY", "ALIPAY_PUBLIC_KEY"] as const;
  const alipayConfigured = alipayKeys.filter((key) => Boolean(env[key]));
  if (alipayConfigured.length > 0 && alipayConfigured.length < alipayKeys.length) {
    add(
      "warn",
      alipayKeys.find((key) => !env[key]) ?? "ALIPAY_APP_ID",
      "支付宝配置不完整：缺少应用 ID / 私钥 / 支付宝公钥时，专业版购买入口保持关闭"
    );
  }

  if (env.NEXT_PUBLIC_POSTHOG_KEY && !env.NEXT_PUBLIC_POSTHOG_HOST) {
    add("warn", "NEXT_PUBLIC_POSTHOG_HOST", "配置了 PostHog key 但缺少 host");
  }

  return {
    errors: issues.filter((issue) => issue.level === "error"),
    warnings: issues.filter((issue) => issue.level === "warn"),
  };
}

/** 把体检结果写进启动日志；绝不因为可选能力缺失中断启动。 */
export function reportEnv(env: EnvLike = process.env): EnvInspection {
  const result = inspectEnv(env);

  for (const issue of result.warnings) {
    console.warn(`[env] ${issue.key}：${issue.message}`);
  }
  for (const issue of result.errors) {
    console.error(`[env] ${issue.key}：${issue.message}`);
  }

  return result;
}
