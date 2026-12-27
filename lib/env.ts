import { createLogger } from "@/lib/logger";
import { resolveSigningSecret } from "@/lib/signing-secret";

const logger = createLogger("env");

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
 * 只报告，不 throw：自托管的常见情况是「先跑起来，再补可选能力」，
 * 必需项缺失时数据库/AI 请求本身也会给出明确错误。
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

    // 与令牌签发共用同一判定（AUTH_SECRET 优先，≥32 字符、非占位值）：
    // 体检通过但签发拒绝、或反过来，都会让「配了密钥却读不了私有主题」变成线上问题。
    const secret = resolveSigningSecret(env);
    if (!secret) {
      add(
        "error",
        "BETTER_AUTH_SECRET",
        "未配置可用的会话签名密钥（AUTH_SECRET / BETTER_AUTH_SECRET 至少 32 字符且不能是示例值）"
      );
    }

    if (!env.NEXT_PUBLIC_SITE_URL && !env.BASE_URL) {
      const alipayReady = Boolean(
        env.ALIPAY_APP_ID && env.ALIPAY_PRIVATE_KEY && env.ALIPAY_PUBLIC_KEY
      );
      add(
        "error",
        "NEXT_PUBLIC_SITE_URL",
        alipayReady
          ? "支付宝已配置但缺少对外地址：异步通知会被写成 localhost，用户付款后权益不会到账"
          : "未配置对外地址：sitemap/OG/OAuth 的绝对链接会回落到 localhost"
      );
    }

    // 声明了反代层数却没有可信代理网段：自研限流会采信代理头，但 better-auth
    // 侧缺少 trustedProxies 会跳过内置限流（见 lib/auth.ts），两者必须配套。
    const hops = Number(env.TRUSTED_PROXY_HOPS ?? "0");
    if (Number.isFinite(hops) && hops > 0 && !env.TRUSTED_PROXY_CIDRS?.trim()) {
      add(
        "error",
        "TRUSTED_PROXY_CIDRS",
        "已设置 TRUSTED_PROXY_HOPS 但缺少 TRUSTED_PROXY_CIDRS：better-auth 内置限流不会启用 IP 维度，请填写可信反代网段（逗号分隔 CIDR）"
      );
    }
  }

  const upstashConfigured = Boolean(
    (env.UPSTASH_REDIS_REST_URL?.trim() && env.UPSTASH_REDIS_REST_TOKEN?.trim()) ||
      (env.KV_REST_API_URL?.trim() && env.KV_REST_API_TOKEN?.trim())
  );
  if (!upstashConfigured) {
    add(
      "warn",
      "UPSTASH_REDIS_REST_URL",
      "未配置 Upstash Redis（UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN，兼容 KV_REST_API_URL / KV_REST_API_TOKEN）：限流退化为进程内固定窗口（单实例可用，多实例不共享；多实例生产必须配置）"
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
      "支付宝配置不完整：缺少应用 ID / 私钥 / 支付宝公钥时，积分包购买与核销保持关闭"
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
    logger.warn(`${issue.key}：${issue.message}`);
  }
  for (const issue of result.errors) {
    logger.error(`${issue.key}：${issue.message}`);
  }

  return result;
}
