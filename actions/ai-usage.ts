"use server";

import { db } from "@/db";
import { aiUsage, user } from "@/db/schema";
import { getCurrentUserId } from "@/lib/shared";
import { ValidationError } from "@/types/errors";
import cuid from "cuid";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";

const getDaysSinceEpoch = (daysAgo: number = 0) =>
  Math.floor(Date.now() / (24 * 60 * 60 * 1000)) - daysAgo;

// Schema for recording usage events (internal use - still tracks tokens)
const recordUsageSchema = z.object({
  promptTokens: z.number().min(0).default(0),
  completionTokens: z.number().min(0).default(0),
  modelId: z.string(),
});

// Schema for timeframe validation
const timeframeSchema = z.union([z.literal("1d"), z.literal("7d"), z.literal("30d")]);

// Types
type Timeframe = z.infer<typeof timeframeSchema>;

// Simplified user-facing interface - only shows requests
interface UsageStats {
  requests: number;
  timeframe: Timeframe;
}

interface ChartDataPoint {
  daysSinceEpoch?: number;
  hoursSinceEpoch?: number;
  date: string;
  totalRequests: number;
}

interface ConsumeAIUsageInput {
  userId: string;
  modelId: string;
  quota?: number;
  promptTokens?: number;
  completionTokens?: number;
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
}: ConsumeAIUsageInput) {
  const id = cuid();
  const createdAt = new Date();
  const daysSinceEpoch = getDaysSinceEpoch(0).toString();

  const quotaUpdate = db.$with("quota_update").as(
    db
      .update(user)
      .set({ aiRequestsUsed: sql`${user.aiRequestsUsed} + 1` })
      .where(
        and(
          eq(user.id, userId),
          quota === undefined ? undefined : lt(user.aiRequestsUsed, quota)
        )
      )
      .returning({ id: user.id })
  );

  const [insertedUsage] = await db
    .with(quotaUpdate)
    .insert(aiUsage)
    .select(
      sql`select ${id}, ${userId}, ${modelId}, ${promptTokens.toString()}, ${completionTokens.toString()}, ${daysSinceEpoch}, ${createdAt.toISOString()} from ${quotaUpdate}`
    )
    .returning();

  return insertedUsage ?? null;
}

export async function recordAIUsage(input: {
  modelId: string;
  promptTokens?: number;
  completionTokens?: number;
}) {
  try {
    const userId = await getCurrentUserId();

    const validation = recordUsageSchema.safeParse(input);
    if (!validation.success) {
      throw new ValidationError("Invalid usage data", validation.error.format());
    }

    const insertedUsage = await consumeAIUsage({ userId, ...validation.data });
    if (!insertedUsage) {
      throw new Error("AI 用量写入失败：当前用户不存在");
    }
    return insertedUsage;
  } catch (error) {
    console.error("Error recording usage:", error);
    throw error;
  }
}

/** 免费用户原子占用一次额度；返回 null 表示已达上限，未写入任何用量。 */
export async function tryConsumeFreeQuota(input: {
  userId: string;
  quota: number;
  modelId: string;
}) {
  return consumeAIUsage(input);
}

/**
 * 流结束后回填 token 计量。
 *
 * 请求计数在进入生成前就已写入（recordAIUsage），这里只补 token，
 * 避免「客户端中断 → onFinish 不跑 → 这次请求不占额度」的绕过。
 */
export async function updateAIUsageTokens(
  id: string,
  promptTokens: number,
  completionTokens: number
) {
  const userId = await getCurrentUserId();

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

export async function getMyUsageStats(timeframe: Timeframe): Promise<UsageStats> {
  try {
    const userId = await getCurrentUserId();

    const validation = timeframeSchema.safeParse(timeframe);
    if (!validation.success) {
      throw new ValidationError("Invalid timeframe");
    }

    const days = timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
    const startDay = getDaysSinceEpoch(days);

    // 只要数量：让数据库数，别把整段历史拉回应用层
    const [row] = await db
      .select({ requests: count() })
      .from(aiUsage)
      .where(and(eq(aiUsage.userId, userId), gte(aiUsage.daysSinceEpoch, startDay.toString())));

    return {
      requests: Number(row?.requests ?? 0),
      timeframe,
    };
  } catch (error) {
    console.error("Error getting usage stats:", error);
    throw error;
  }
}

export async function getMyAllTimeRequestCount(userId: string): Promise<number> {
  try {
    const result = await db
      .select({ count: count() })
      .from(aiUsage)
      .where(eq(aiUsage.userId, userId));

    return result[0]?.count ?? 0;
  } catch (error) {
    console.error("Error getting all-time request count:", error);
    throw error;
  }
}

export async function getMyUsageChartData(timeframe: Timeframe): Promise<ChartDataPoint[]> {
  try {
    const userId = await getCurrentUserId();

    const validation = timeframeSchema.safeParse(timeframe);
    if (!validation.success) {
      throw new ValidationError("Invalid timeframe");
    }

    // For 1d, we want hourly granularity
    if (timeframe === "1d") {
      const hours = 24;
      const startTime = Date.now() - hours * 60 * 60 * 1000;

      // 按小时在数据库里聚合，只取回最多 24 个桶
      const rows = await db
        .select({
          hour: sql<number>`floor(extract(epoch from ${aiUsage.createdAt}) / 3600)`,
          total: count(),
        })
        .from(aiUsage)
        .where(and(eq(aiUsage.userId, userId), gte(aiUsage.createdAt, new Date(startTime))))
        .groupBy(sql`floor(extract(epoch from ${aiUsage.createdAt}) / 3600)`);

      const byHour = new Map(rows.map((r) => [Number(r.hour), Number(r.total)]));

      const chartData: ChartDataPoint[] = [];
      for (let i = hours - 1; i >= 0; i--) {
        const hourStart = Date.now() - i * 60 * 60 * 1000;
        const hoursSinceEpoch = Math.floor(hourStart / (60 * 60 * 1000));

        chartData.push({
          hoursSinceEpoch,
          date: new Date(hourStart).toISOString(),
          totalRequests: byHour.get(hoursSinceEpoch) ?? 0,
        });
      }

      return chartData;
    }

    // Daily logic for 7d and 30d
    const days = timeframe === "7d" ? 7 : 30;
    const startDay = getDaysSinceEpoch(days);

    // 按天聚合：days_since_epoch 本身就是分桶键
    const rows = await db
      .select({ day: aiUsage.daysSinceEpoch, total: count() })
      .from(aiUsage)
      .where(and(eq(aiUsage.userId, userId), gte(aiUsage.daysSinceEpoch, startDay.toString())))
      .groupBy(aiUsage.daysSinceEpoch);

    const byDay = new Map(rows.map((r) => [Number(r.day), Number(r.total)]));

    const chartData: ChartDataPoint[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const daysSince = getDaysSinceEpoch(i);

      chartData.push({
        daysSinceEpoch: daysSince,
        date: new Date(daysSince * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
        totalRequests: byDay.get(daysSince) ?? 0,
      });
    }

    return chartData;
  } catch (error) {
    console.error("Error getting usage chart data:", error);
    throw error;
  }
}

// Internal function for detailed usage (including tokens) - not exposed to users
export async function getDetailedUsageStats(
  timeframe: Timeframe,
  modelId: string
): Promise<{
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  timeframe: Timeframe;
}> {
  try {
    const userId = await getCurrentUserId();

    const validation = timeframeSchema.safeParse(timeframe);
    if (!validation.success) {
      throw new ValidationError("Invalid timeframe");
    }

    const days = timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
    const startDay = getDaysSinceEpoch(days);

    // Get user's events for the model
    const [row] = await db
      .select({
        requests: count(),
        promptTokens: sql<string>`coalesce(sum((${aiUsage.promptTokens})::int), 0)`,
        completionTokens: sql<string>`coalesce(sum((${aiUsage.completionTokens})::int), 0)`,
      })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          eq(aiUsage.modelId, modelId),
          gte(aiUsage.daysSinceEpoch, startDay.toString())
        )
      );

    const requests = Number(row?.requests ?? 0);
    const promptTokens = Number(row?.promptTokens ?? 0);
    const completionTokens = Number(row?.completionTokens ?? 0);
    const totalTokens = promptTokens + completionTokens;

    return {
      requests,
      promptTokens,
      completionTokens,
      totalTokens,
      timeframe,
    };
  } catch (error) {
    console.error("Error getting detailed usage stats:", error);
    throw error;
  }
}
