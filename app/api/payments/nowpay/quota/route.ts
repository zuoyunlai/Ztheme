import { NextRequest, NextResponse } from "next/server";

import { handleError, jsonError } from "@/lib/error-response";
import { getNowpayQuota } from "@/lib/nowpay/service";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId } from "@/lib/shared";
import { RateLimitError } from "@/types/errors";

/**
 * GET /api/payments/nowpay/quota
 *
 * 查询当前登录用户的付费积分余额（quota.query）。
 * 查询失败返回非 2xx 与明确错误，绝不把失败当作零余额。
 * external_buyer_id 使用应用内用户 ID（与服务端核销时一致）。
 *
 * 每次成功查询会调用支付宝上游，因此按用户限流并缓存 10 秒成功结果；
 * 失败结果不缓存，避免上游短暂抖动被放大成持续 10 秒的失败。
 */
export const runtime = "nodejs";

const QUOTA_CACHE_TTL_MS = 10_000;
const MAX_CACHED_USERS = 500;

type QuotaResult = Awaited<ReturnType<typeof getNowpayQuota>>;
const quotaCache = new Map<string, { expiresAt: number; result: QuotaResult }>();

function readCachedQuota(userId: string): QuotaResult | null {
  const entry = quotaCache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    quotaCache.delete(userId);
    return null;
  }
  return entry.result;
}

function writeCachedQuota(userId: string, result: QuotaResult): void {
  if (quotaCache.size >= MAX_CACHED_USERS) {
    const now = Date.now();
    for (const [key, entry] of quotaCache) {
      if (entry.expiresAt <= now) quotaCache.delete(key);
    }
    if (quotaCache.size >= MAX_CACHED_USERS) {
      const oldest = quotaCache.keys().next().value;
      if (oldest !== undefined) quotaCache.delete(oldest);
    }
  }
  quotaCache.set(userId, { expiresAt: Date.now() + QUOTA_CACHE_TTL_MS, result });
}

export async function GET(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);

    const limited = await rateLimit(
      `payments:nowpay:quota:${userId}`,
      { limit: 30, windowSeconds: 60 },
      { failClosed: true }
    );
    if (!limited.success) throw new RateLimitError(limited.reset);

    const cached = readCachedQuota(userId);
    const result = cached ?? (await getNowpayQuota(userId));
    if (!cached && result.ok) writeCachedQuota(userId, result);

    if (!result.ok) {
      return jsonError(
        "POINTS_UNAVAILABLE",
        result.error,
        result.subCode ? { subCode: result.subCode } : undefined,
        502
      );
    }
    return NextResponse.json(
      { quota: result.quota },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleError(error, { route: "/api/payments/nowpay/quota" });
  }
}
