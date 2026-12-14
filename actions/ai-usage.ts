"use server";

import { getCurrentUserId } from "@/lib/shared";
import {
  countUsageRequestsForUser,
  getDetailedUsageForUser,
  getUsageChartDataForUser,
  type UsageChartDataPoint,
} from "@/lib/ai-usage-core";
import { ValidationError } from "@/types/errors";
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

/**
 * 用量查询的数据库访问在 lib/ai-usage-core（非 use server 模块）。
 * 本文件只保留会话身份、参数校验与结果映射。
 */

function assertTimeframe(timeframe: Timeframe): void {
  const validation = timeframeSchema.safeParse(timeframe);
  if (!validation.success) {
    throw new ValidationError("Invalid timeframe");
  }
}

export async function getMyUsageStats(timeframe: Timeframe): Promise<UsageStats> {
  try {
    const userId = await getCurrentUserId();
    assertTimeframe(timeframe);

    return {
      requests: await countUsageRequestsForUser(userId, timeframe),
      timeframe,
    };
  } catch (error) {
    console.error("Error getting usage stats:", error);
    throw error;
  }
}

export async function getMyUsageChartData(
  timeframe: Timeframe
): Promise<UsageChartDataPoint[]> {
  try {
    const userId = await getCurrentUserId();
    assertTimeframe(timeframe);

    return await getUsageChartDataForUser(userId, timeframe);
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
    assertTimeframe(timeframe);

    const data = await getDetailedUsageForUser(userId, timeframe, modelId);
    return { ...data, timeframe };
  } catch (error) {
    console.error("Error getting detailed usage stats:", error);
    throw error;
  }
}
