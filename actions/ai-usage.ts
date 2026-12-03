"use server";

import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { getCurrentUserId } from "@/lib/shared";
import { getDaysSinceEpoch, getUsageWindowStartDay } from "@/lib/ai-usage-core";
import { ValidationError } from "@/types/errors";
import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import { z } from "zod";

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

/**
 * 额度占用、token 回填与全量计数在 lib/ai-usage-core（非 use server 模块）。
 * 本文件只保留面向当前会话的读取 action。
 */

export async function getMyUsageStats(timeframe: Timeframe): Promise<UsageStats> {
  try {
    const userId = await getCurrentUserId();

    const validation = timeframeSchema.safeParse(timeframe);
    if (!validation.success) {
      throw new ValidationError("Invalid timeframe");
    }

    const days = timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
    // 1d 只有「最近 24 小时」这一种说法：按天桶算会滑成两天，跟小时图对不上
    const windowFilter =
      timeframe === "1d"
        ? gte(aiUsage.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))
        : gte(aiUsage.daysSinceEpoch, getUsageWindowStartDay(days).toString());

    // 只要数量：让数据库数，别把整段历史拉回应用层
    const [row] = await db
      .select({ requests: count() })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          windowFilter,
          // refunded 是失败并已退还额度的调用，不计入用户发起的请求数
          ne(aiUsage.tier, "refunded")
        )
      );

    return {
      requests: Number(row?.requests ?? 0),
      timeframe,
    };
  } catch (error) {
    console.error("Error getting usage stats:", error);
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
        .where(
          and(
            eq(aiUsage.userId, userId),
            gte(aiUsage.createdAt, new Date(startTime)),
            ne(aiUsage.tier, "refunded")
          )
        )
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
    const startDay = getUsageWindowStartDay(days);

    // 按天聚合：days_since_epoch 本身就是分桶键
    const rows = await db
      .select({ day: aiUsage.daysSinceEpoch, total: count() })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          gte(aiUsage.daysSinceEpoch, startDay.toString()),
          ne(aiUsage.tier, "refunded")
        )
      )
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
    const windowFilter =
      timeframe === "1d"
        ? gte(aiUsage.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))
        : gte(aiUsage.daysSinceEpoch, getUsageWindowStartDay(days).toString());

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
          windowFilter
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
