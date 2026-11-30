import { and, desc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import type { DbExecutor } from "@/db";
import { subscription, user } from "@/db/schema";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";

/**
 * 权益判定的**唯一真源**。
 *
 * 全站只有这里能回答「这个用户此刻有什么权益」。别的模块一律调用本文件，
 * 不要自己去查 subscription 表或算额度——那正是权益分叉的开始。
 *
 * 三条规则：
 * 1. **到期即回收**：只认 status='active' **且** currentPeriodEnd > now。
 *    旧的判定只看 status，过期的订阅会永久有效——付费墙一上线这就是漏收。
 * 2. **免费额度只计免费消耗**：计数器是 user.ai_requests_used，
 *    只在 free 档递增；Pro 期间的用量不计入，用户降级后仍有完整免费额度。
 * 3. **不依赖支付服务商**：判定只看 status 与到期时间，
 *    手动开通 / 微信 / 支付宝产出的记录对判定层是同一种东西（见 ADR-0001）。
 */

export type EntitlementTier = "free" | "pro";

export interface EntitlementSnapshot {
  tier: EntitlementTier;
  /** Pro 的当前周期到期时间；free 恒为 null。 */
  currentPeriodEnd: Date | null;
  /** 免费额度已消耗（只计免费期消耗）。 */
  freeAiRequestsUsed: number;
  /** 免费额度剩余；Pro 恒为 Infinity。 */
  freeAiRequestsRemaining: number;
}

/**
 * 当前生效的订阅。
 *
 * 到期即回收靠这一条：`currentPeriodEnd > now`。
 * 不需要定时任务把状态刷成 expired——判定时算，比定时任务更准也更少状态。
 */
export async function getActiveSubscription(
  userId: string,
  executor: DbExecutor = db
): Promise<typeof subscription.$inferSelect | null> {
  const now = new Date();
  const rows = await executor
    .select()
    .from(subscription)
    .where(
      and(
        eq(subscription.userId, userId),
        eq(subscription.status, "active"),
        gt(subscription.currentPeriodEnd, now)
      )
    )
    // 同一用户可能有多条 active 记录（换渠道、重复开通）→ 取最新一条。
    // 过期行在 WHERE 里已被滤掉，排序只在有效行之间生效。
    .orderBy(desc(subscription.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/** 是否为 Pro（含到期回收判定）。所有「要不要放开限制」都走它。 */
export async function isProUser(userId: string, executor: DbExecutor = db): Promise<boolean> {
  return (await getActiveSubscription(userId, executor)) !== null;
}

/**
 * 免费额度已消耗。
 *
 * 数据源是 user.ai_requests_used，而不是 ai_usage 行数——
 * ai_usage 是用量流水（Pro 期也写），拿它当额度计数器会把 Pro 用量算进免费额度。
 */
export async function getFreeAiRequestsUsed(
  userId: string,
  executor: DbExecutor = db
): Promise<number> {
  const rows = await executor
    .select({ used: user.aiRequestsUsed })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return Number(rows[0]?.used ?? 0);
}

/** 一次性拿到判定需要的全部事实。 */
export async function getEntitlementSnapshot(
  userId: string,
  executor: DbExecutor = db
): Promise<EntitlementSnapshot> {
  const [active, freeAiRequestsUsed] = await Promise.all([
    getActiveSubscription(userId, executor),
    getFreeAiRequestsUsed(userId, executor),
  ]);

  if (active) {
    return {
      tier: "pro",
      currentPeriodEnd: active.currentPeriodEnd,
      freeAiRequestsUsed,
      freeAiRequestsRemaining: Infinity,
    };
  }

  return {
    tier: "free",
    currentPeriodEnd: null,
    freeAiRequestsUsed,
    freeAiRequestsRemaining: Math.max(0, AI_REQUEST_FREE_TIER_LIMIT - freeAiRequestsUsed),
  };
}
