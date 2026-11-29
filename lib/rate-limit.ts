import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitConfig = {
  limit: number;
  windowSeconds: number;
};

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
};

/**
 * 限流用的客户端 IP。
 *
 * 取 X-Forwarded-For 的第一段等于信任客户端自己填的值：轮换该头就能每次拿到
 * 新额度。反向代理会在右侧追加它看到的地址，所以有 x-real-ip 时优先用它，
 * 否则取最右一段。两者都没有时落到同一个 anonymous 桶，而不是放行。
 */
export function clientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (!forwarded) return "anonymous";

  const parts = forwarded
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  return parts[parts.length - 1] ?? "anonymous";
}

/**
 * 进程内固定窗口限流。
 *
 * 自托管没有 Upstash/Vercel KV 时的降级实现：单实例可用，多实例各自计数。
 * 它的目标不是替代分布式限流，而是让「没配 KV」从 500 变成可用的功能。
 */
export function createMemoryRateLimiter(
  config: RateLimitConfig,
  now: () => number = Date.now
) {
  const windowMs = config.windowSeconds * 1000;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    consume(key: string): RateLimitResult {
      const current = now();

      // 低频清理：避免大量一次性 IP 让 Map 无限增长
      if (buckets.size > 10_000) {
        for (const [bucketKey, value] of buckets) {
          if (value.resetAt <= current) buckets.delete(bucketKey);
        }
      }

      let bucket = buckets.get(key);

      if (!bucket || bucket.resetAt <= current) {
        bucket = { count: 0, resetAt: current + windowMs };
        buckets.set(key, bucket);
      }

      if (bucket.count >= config.limit) {
        return {
          success: false,
          limit: config.limit,
          remaining: 0,
          reset: bucket.resetAt,
        };
      }

      bucket.count += 1;
      return {
        success: true,
        limit: config.limit,
        remaining: Math.max(0, config.limit - bucket.count),
        reset: bucket.resetAt,
      };
    },
  };
}

const memoryLimiters = new Map<
  string,
  ReturnType<typeof createMemoryRateLimiter>
>();
const upstashLimiters = new Map<string, Ratelimit>();
let warnedAboutFallback = false;

function hasUpstashConfig(): boolean {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function memoryLimiterFor(config: RateLimitConfig) {
  const key = `${config.limit}:${config.windowSeconds}`;
  let limiter = memoryLimiters.get(key);
  if (!limiter) {
    limiter = createMemoryRateLimiter(config);
    memoryLimiters.set(key, limiter);
  }
  return limiter;
}

function upstashLimiterFor(config: RateLimitConfig): Ratelimit {
  const key = `${config.limit}:${config.windowSeconds}`;
  let limiter = upstashLimiters.get(key);
  if (!limiter) {
    // 沿用 Vercel KV 时代的环境变量名：迁移时不需要改部署配置
    const redis = new Redis({
      url: process.env.KV_REST_API_URL,
      token: process.env.KV_REST_API_TOKEN,
    });
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(config.limit, `${config.windowSeconds}s`),
    });
    upstashLimiters.set(key, limiter);
  }
  return limiter;
}

/**
 * 统一限流入口。
 *
 * - 配了 Upstash KV：走分布式固定窗口；
 * - 没配：退化为进程内固定窗口并只告警一次；
 * - 运行期 KV 故障：同样降级，不让 AI/发布整条链路 500。
 */
export async function rateLimit(
  key: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  if (!hasUpstashConfig()) {
    if (!warnedAboutFallback) {
      warnedAboutFallback = true;
      console.warn(
        "[rate-limit] 未配置 KV_REST_API_URL/KV_REST_API_TOKEN，使用进程内固定窗口（多实例不共享）"
      );
    }
    return memoryLimiterFor(config).consume(key);
  }

  try {
    const result = await upstashLimiterFor(config).limit(key);
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    };
  } catch (error) {
    if (!warnedAboutFallback) {
      warnedAboutFallback = true;
      console.warn("[rate-limit] KV 不可用，降级为进程内固定窗口：", error);
    }
    return memoryLimiterFor(config).consume(key);
  }
}
