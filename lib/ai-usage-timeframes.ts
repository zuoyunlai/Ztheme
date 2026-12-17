/**
 * AI 用量统计的时间范围（客户端与服务端共用的纯模块）。
 *
 * 放在 lib 而不是 actions：actions 是 "use server" 模块，客户端只能拿到函数，
 * 不能共享类型与选项常量；这里不碰数据库、不碰会话，客户端可直接 import。
 */

export const AI_USAGE_TIMEFRAMES = ["1d", "7d", "30d"] as const;

export type AiUsageTimeframe = (typeof AI_USAGE_TIMEFRAMES)[number];

export const AI_USAGE_TIMEFRAME_LABELS: Record<AiUsageTimeframe, string> = {
  "1d": "最近 24 小时",
  "7d": "最近 7 天",
  "30d": "最近 30 天",
};

export function isAiUsageTimeframe(value: unknown): value is AiUsageTimeframe {
  return typeof value === "string" && (AI_USAGE_TIMEFRAMES as readonly string[]).includes(value);
}

/** 时间范围对应的天数；1d 走小时桶，其余按天桶。 */
export function aiUsageTimeframeDays(timeframe: AiUsageTimeframe): number {
  return timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
}

export interface AiUsageStats {
  requests: number;
  timeframe: AiUsageTimeframe;
}

export interface AiUsageChartPoint {
  daysSinceEpoch?: number;
  hoursSinceEpoch?: number;
  date: string;
  totalRequests: number;
}
