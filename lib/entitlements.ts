import { and, desc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import type { DbExecutor } from "@/db";
import { aiFeatureQuota, subscription } from "@/db/schema";
import { AI_FEATURE_QUOTA, type AiFeature } from "@/lib/ai/features";

/**
 * 权益判定的**唯一真源**。
 *
 * 全站只有这里能回答「这个用户此刻有什么权益」。别的模块一律调用本文件，
 * 不要自己去查 subscription 表或算额度——那正是权益分叉的开始。
 *
 * 三条规则：
 * 1. **到期即回收**：只认 status='active' **且** currentPeriodEnd > now。
 *    旧的判定只看 status，过期的订阅会永久有效——付费墙一上线这就是漏收。
 * 2. **免费额度按功能分档**：真源是 `ai_feature_quota` 表（每功能一行）。
 *    `user.ai_requests_used` 只记历史总次数，**不参与判定**。
 * 3. **不依赖支付服务商**：判定只看 status 与到期时间，
 *    手动开通 / 微信 / 支付宝产出的记录对判定层是同一种东西（见 ADR-0001）。
 */

export type EntitlementTier = "free" | "pro";

export interface EntitlementSnapshot {
  tier: EntitlementTier;
  /** Pro 的当前周期到期时间；free 恒为 null。 */
  currentPeriodEnd: Date | null;
  /** 免费额度已消耗（所有 AI 功能加总，展示用）。 */
  freeAiRequestsUsed: number;
  /**
   * **生成主题**这一档的免费剩余次数。
   *
   * 额度按功能分档之后，「还剩几次」不再是一个数——生成 3 次、
   * 辅助功能各 1 次。UI 上说的「免费额度还剩几次」指的也是生成，
   * 所以这个字段与 `freeAiByFeature["generate-theme"].remaining` 是同一个值。
   */
  freeAiRequestsRemaining: number;
  /** 按功能的额度明细。Pro 恒为 Infinity。 */
  freeAiByFeature: Record<
    AiFeature,
    { used: number; limit: number; remaining: number }
  >;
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

type FreeAiQuota = {
  /** 所有功能加总的已消耗次数（展示用）。 */
  totalUsed: number;
  /** 按功能的已消耗与剩余。 */
  byFeature: Record<AiFeature, { used: number; limit: number; remaining: number }>;
};

/**
 * 一次读出免费额度明细。
 *
 * `ai_feature_quota` 是「每功能一行」，所以「加总值」与「按功能明细」
 * 来自**同一批行**，查一次就够。之前的实现查两遍（一次只取 used 求和、
 * 一次取 feature+used），而 getEntitlementSnapshot 在 AI 热路径上每次都会调用，
 * 等于每次请求多打一条完全相同的查询。
 */
async function readFreeAiQuota(
  userId: string,
  executor: DbExecutor = db
): Promise<FreeAiQuota> {
  const rows = await executor
    .select({ feature: aiFeatureQuota.feature, used: aiFeatureQuota.used })
    .from(aiFeatureQuota)
    .where(eq(aiFeatureQuota.userId, userId));

  const usedByFeature = new Map<string, number>();
  let totalUsed = 0;
  for (const row of rows) {
    const used = Number(row.used ?? 0);
    totalUsed += used;
    usedByFeature.set(row.feature, used);
  }

  const byFeature = {} as Record<
    AiFeature,
    { used: number; limit: number; remaining: number }
  >;
  for (const [feature, limit] of Object.entries(AI_FEATURE_QUOTA) as [
    AiFeature,
    number,
  ][]) {
    const used = usedByFeature.get(feature) ?? 0;
    byFeature[feature] = { used, limit, remaining: Math.max(0, limit - used) };
  }

  return { totalUsed, byFeature };
}

/**
 * 免费额度已消耗（**所有功能加总**，展示用）。
 *
 * 数据源是 `ai_feature_quota`：额度按功能分档（生成 3 次、辅助各 1 次），
 * 每一档一行。加总值只适合做「一共用了几次」这类展示，
 * **不能**拿去减某一个功能的上限——要按功能判断请用 `getFreeAiByFeature`。
 */
export async function getFreeAiRequestsUsed(
  userId: string,
  executor: DbExecutor = db
): Promise<number> {
  return (await readFreeAiQuota(userId, executor)).totalUsed;
}

/** 按功能的免费额度明细。 */
export async function getFreeAiByFeature(
  userId: string,
  executor: DbExecutor = db
): Promise<Record<AiFeature, { used: number; limit: number; remaining: number }>> {
  return (await readFreeAiQuota(userId, executor)).byFeature;
}

/** 一次性拿到判定需要的全部事实。 */
export async function getEntitlementSnapshot(
  userId: string,
  executor: DbExecutor = db
): Promise<EntitlementSnapshot> {
  // 两条查询：一条订阅、一条额度表。额度表只查一次，两种口径都从同一批行算。
  const [active, quota] = await Promise.all([
    getActiveSubscription(userId, executor),
    readFreeAiQuota(userId, executor),
  ]);

  if (active) {
    return {
      tier: "pro",
      currentPeriodEnd: active.currentPeriodEnd,
      freeAiRequestsUsed: quota.totalUsed,
      freeAiRequestsRemaining: Infinity,
      freeAiByFeature: quota.byFeature,
    };
  }

  return {
    tier: "free",
    currentPeriodEnd: null,
    freeAiRequestsUsed: quota.totalUsed,
    freeAiRequestsRemaining: quota.byFeature["generate-theme"].remaining,
    freeAiByFeature: quota.byFeature,
  };
}
