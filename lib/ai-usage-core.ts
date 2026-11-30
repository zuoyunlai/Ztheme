import cuid from "cuid";
import { and, count, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { aiUsage, user } from "@/db/schema";
import { ValidationError } from "@/types/errors";

/**
 * AI 用量的内部写路径。
 *
 * 这些函数接受调用方传入的 userId，因此**不能**出现在 "use server" 模块里：
 * 一旦被注册成 Server Action，客户端就能拿别人的 userId 烧额度或改用量。
 * 身份由 API 路由校验会话/Bearer 后显式传入。
 */

const recordUsageSchema = z.object({
  promptTokens: z.number().min(0).default(0),
  completionTokens: z.number().min(0).default(0),
  modelId: z.string(),
});

export const getDaysSinceEpoch = (daysAgo: number = 0) =>
  Math.floor(Date.now() / (24 * 60 * 60 * 1000)) - daysAgo;

/**
 * N 天统计窗口的起始日。窗口包含今天，所以起点是 N-1 天前；
 * 直接用 N 天前会数成 N+1 个日桶，标题写「最近 7 天」却多算一天。
 */
export const getUsageWindowStartDay = (days: number) =>
  getDaysSinceEpoch(Math.max(0, days - 1));

/**
 * 占用的是哪一档的额度。
 *
 * - `free`：计入 user.ai_requests_used（免费额度计数器），受 quota 限制
 * - `pro` ：只写用量流水，**不**计入免费额度计数器，也不受 quota 限制
 *
 * 分档是必须的：免费额度计数器若把 Pro 期间的用量也累加，
 * 用户订阅一段时间再降级，就会因为「已用次数」早已超过上限而被永久锁死。
 */
export type UsageTier = "free" | "pro";

interface ConsumeAIUsageInput {
  userId: string;
  modelId: string;
  quota?: number;
  promptTokens?: number;
  completionTokens?: number;
  tier?: UsageTier;
}

/**
 * 单条 SQL 完成「占用额度 + 记录用量」。
 *
 * user.aiRequestsUsed 的 UPDATE 行锁会串行化同一用户的并发占用；仅给 ai_usage
 * 加 count 子查询不够——并发语句可能读到同一快照，仍然超额。CTE 让计数与
 * 用量行同事务提交，Neon HTTP 也不需要多语句事务。
 */
async function consumeAIUsage({
  userId,
  modelId,
  quota,
  promptTokens = 0,
  completionTokens = 0,
  tier = "free",
}: ConsumeAIUsageInput) {
  const id = cuid();
  const createdAt = new Date();
  const daysSinceEpoch = getDaysSinceEpoch(0).toString();

  const quotaUpdate = db.$with("quota_update").as(
    db
      .update(user)
      .set(
        // 只有 free 档动免费额度计数器；pro 档只碰一下用户行（保持行锁语义）。
        tier === "free"
          ? { aiRequestsUsed: sql`${user.aiRequestsUsed} + 1` }
          : { updatedAt: createdAt }
      )
      .where(
        and(
          eq(user.id, userId),
          tier === "free" && quota !== undefined ? lt(user.aiRequestsUsed, quota) : undefined
        )
      )
      .returning({ id: user.id })
  );

  const [insertedUsage] = await db
    .with(quotaUpdate)
    .insert(aiUsage)
    .select(
      sql`select ${id}, ${userId}, ${modelId}, ${promptTokens.toString()}, ${completionTokens.toString()}, ${daysSinceEpoch}, ${createdAt.toISOString()}, ${tier} from ${quotaUpdate}`
    )
    .returning();

  return insertedUsage ?? null;
}

export async function recordAIUsageForUser(
  userId: string,
  input: { modelId: string; promptTokens?: number; completionTokens?: number }
) {
  const validation = recordUsageSchema.safeParse(input);
  if (!validation.success) {
    throw new ValidationError("Invalid usage data", validation.error.format());
  }

  // 订阅期用量：只记流水，不占免费额度。
  const insertedUsage = await consumeAIUsage({ userId, ...validation.data, tier: "pro" });
  if (!insertedUsage) {
    throw new Error("AI 用量写入失败：当前用户不存在");
  }
  return insertedUsage;
}

/** 免费用户原子占用一次额度；返回 null 表示已达上限，未写入任何用量。 */
export async function tryConsumeFreeQuota(input: {
  userId: string;
  quota: number;
  modelId: string;
}) {
  return consumeAIUsage({ ...input, tier: "free" });
}

/**
 * 流结束后回填 token 计量。
 *
 * 请求计数在进入生成前就已写入，这里只补 token，
 * 避免「客户端中断 → onFinish 不跑 → 这次请求不占额度」的绕过。
 */
export async function updateAIUsageTokensForUser(
  userId: string,
  id: string,
  promptTokens: number,
  completionTokens: number
) {
  const [updated] = await db
    .update(aiUsage)
    .set({
      promptTokens: Math.max(0, Math.floor(promptTokens)).toString(),
      completionTokens: Math.max(0, Math.floor(completionTokens)).toString(),
    })
    .where(and(eq(aiUsage.id, id), eq(aiUsage.userId, userId)))
    .returning({ id: aiUsage.id });

  return updated;
}

export async function getAllTimeRequestCount(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(aiUsage)
    .where(eq(aiUsage.userId, userId));

  return result[0]?.count ?? 0;
}

/**
 * 只统计免费档的用量行数。
 *
 * 与 getAllTimeRequestCount 的差别就是 Pro 期用量——降级后要重算剩余额度时用它。
 */
export async function getFreeTierRequestCount(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.tier, "free")));

  return result[0]?.count ?? 0;
}
