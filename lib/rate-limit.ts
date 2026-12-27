import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

import { createLogger } from "@/lib/logger";
import { RateLimitUnavailableError } from "@/types/errors";

const logger = createLogger("rate-limit");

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
 * 可信反代层数。
 *
 * 0（默认）：客户端直连，**不信任任何代理头**。
 * N：前面有 N 层反代（nginx / Vercel / Cloudflare），从 X-Forwarded-For
 * 右侧数第 N 段才是真实 IP。
 *
 * R-05：改动前这里无条件信任 x-real-ip、否则取 XFF 最右段。
 * 客户端直连时这两个头完全由自己控制——轮换 header 就能每次拿到新额度，
 * 所有 IP 限流形同虚设。而更糟的是防线建立在可伪造的输入上：
 * 仓库自己已经知道 client_id 半公开就能做 CPU 放大（lib/oauth.ts 的注释），
 * 闸门却正是这个可伪造的 IP。
 *
 * 能不能采信代理头**无法从请求本身判断**——只有部署方知道前面有几层反代，
 * 所以必须由部署方声明。直连部署（本地、docker compose 直出 3000）保持 0；
 * 有反代时按实际层数设置。
 */
function trustedProxyHops(): number {
  const raw = process.env.TRUSTED_PROXY_HOPS;
  if (!raw) return 0;
  const hops = Number(raw);
  return Number.isFinite(hops) && hops > 0 ? Math.floor(hops) : 0;
}

/**
 * 限流用的客户端 IP。
 *
 * 返回 null 表示**取不到可信 IP**。调用方应当跳过 IP 维度限流，
 * 而不是把请求塞进一个假的共享桶——那会误伤所有正常用户。
 * IP 维度只是辅键：AI 端点有用户维度兜底，OAuth 有 client_id 维度兜底。
 */
export function clientIp(headers: Headers): string | null {
  const hops = trustedProxyHops();
  if (hops <= 0) return null;

  // x-real-ip 优先：它是反代**直接观察**到的客户端地址；
  // X-Forwarded-For 是追加链，越往左越可能是客户端自己填的。
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    // 从右侧数第 hops 段。反代会把自己看到的地址追加在右侧，
    // 左侧那些是客户端自己填的，不能拿来分桶。
    const index = parts.length - hops;
    // 跳数不够：请求没经过预期的反代层数，来源不可信
    return index >= 0 ? (parts[index] ?? null) : null;
  }

  return null;
}

/** 进程内限流最多跟踪的桶数：防止大量一次性 key（如随机邮箱）让 Map 无界增长。 */
export const MAX_MEMORY_RATE_LIMIT_BUCKETS = 10_000;

/** 桶满后的过期清理节流间隔：避免每个新 key 都遍历整张表（CPU 放大）。 */
const BUCKET_PRUNE_INTERVAL_MS = 1_000;

type MemoryBucket = { count: number; resetAt: number };

/**
 * 进程内固定窗口限流。
 *
 * 自托管没有 Upstash/Vercel KV 时的降级实现：单实例可用，多实例各自计数。
 * 它的目标不是替代分布式限流，而是让「没配 KV」从 500 变成可用的功能。
 *
 * 内存上界：最多 MAX_MEMORY_RATE_LIMIT_BUCKETS 个桶 + 1 个溢出桶。桶数达到上限后
 * 新 key 共用溢出桶（不移除既有桶，避免攻击者用大量新 key 冲掉目标用户的计数）。
 */
export function createMemoryRateLimiter(
  config: RateLimitConfig,
  now: () => number = Date.now
) {
  const windowMs = config.windowSeconds * 1000;
  const buckets = new Map<string, MemoryBucket>();
  let overflowBucket: MemoryBucket | null = null;
  let lastPruneAt = -Infinity;

  const freshBucket = (current: number): MemoryBucket => ({
    count: 0,
    resetAt: current + windowMs,
  });

  const consumeBucket = (bucket: MemoryBucket): RateLimitResult => {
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
  };

  return {
    consume(key: string): RateLimitResult {
      const current = now();

      // 桶满后按节流间隔清理过期桶，避免每次新 key 都遍历整张表
      if (
        buckets.size >= MAX_MEMORY_RATE_LIMIT_BUCKETS &&
        current - lastPruneAt >= BUCKET_PRUNE_INTERVAL_MS
      ) {
        lastPruneAt = current;
        for (const [bucketKey, value] of buckets) {
          if (value.resetAt <= current) buckets.delete(bucketKey);
        }
      }

      const existing = buckets.get(key);
      if (existing) {
        if (existing.resetAt <= current) {
          const fresh = freshBucket(current);
          buckets.set(key, fresh);
          return consumeBucket(fresh);
        }
        return consumeBucket(existing);
      }

      if (buckets.size < MAX_MEMORY_RATE_LIMIT_BUCKETS) {
        const fresh = freshBucket(current);
        buckets.set(key, fresh);
        return consumeBucket(fresh);
      }

      if (!overflowBucket || overflowBucket.resetAt <= current) {
        overflowBucket = freshBucket(current);
      }
      return consumeBucket(overflowBucket);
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
  config: RateLimitConfig,
  options: { failClosed?: boolean } = {}
): Promise<RateLimitResult> {
  if (!hasUpstashConfig()) {
    if (!warnedAboutFallback) {
      warnedAboutFallback = true;
      logger.warn(
        "未配置 KV_REST_API_URL/KV_REST_API_TOKEN，使用进程内固定窗口（单实例可用，多实例不共享；多实例生产请配置 Upstash KV）"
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
      logger.warn("KV 不可用，降级为进程内固定窗口", { error: error instanceof Error ? error.message : String(error) });
    }
    // R-05：高成本端点（AI 生成 / OAuth 兑换）在 KV 故障时**拒绝**而不是放行。
    // 降级放行等于「KV 一挂，限流全失效」——正好在故障窗口里放开滥用。
    if (options.failClosed) {
      throw new RateLimitUnavailableError();
    }
    return memoryLimiterFor(config).consume(key);
  }
}
