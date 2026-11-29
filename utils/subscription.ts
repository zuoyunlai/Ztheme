import { AI_REQUEST_FREE_TIER_LIMIT, MAX_FREE_THEMES } from "@/lib/constants";
import type { SubscriptionStatus } from "@/types/subscription";

type Feature = {
  description: string;
  status: "done" | "pending";
};

/**
 * 把 /api/subscription 的响应收窄成 SubscriptionStatus。
 * 500 时接口返回 {error}，直接当状态用会让 requestsRemaining 变成 undefined，
 * 额度判断（undefined <= 0 为 false）于是放行本应被拦下的请求。
 */
export function parseSubscriptionStatus(payload: unknown): SubscriptionStatus {
  if (!payload || typeof payload !== "object") {
    throw new Error("订阅状态格式异常");
  }

  const { isSubscribed, requestsUsed, requestsRemaining } = payload as Record<string, unknown>;
  if (
    typeof isSubscribed !== "boolean" ||
    typeof requestsUsed !== "number" ||
    (requestsRemaining !== null && typeof requestsRemaining !== "number")
  ) {
    throw new Error("订阅状态格式异常");
  }

  return {
    isSubscribed,
    requestsUsed,
    // Pro 的 Infinity 经 JSON 序列化会变成 null，读回时还原为「不限」
    requestsRemaining: requestsRemaining === null ? Infinity : requestsRemaining,
  };
}

export const FREE_SUB_FEATURES: Feature[] = [
  { description: "完整的主题定制", status: "done" },
  { description: `AI 生成主题 ${AI_REQUEST_FREE_TIER_LIMIT} 次`, status: "done" },
  { description: `最多保存与分享 ${MAX_FREE_THEMES} 套主题`, status: "done" },
  { description: "通过 CSS 变量导入主题", status: "done" },
  { description: "通过 CSS 变量导出主题", status: "done" },
  { description: "通过 Shadcn Registry 命令导出主题", status: "done" },
  { description: "对比度检查", status: "done" },
];

export const PRO_SUB_FEATURES: Feature[] = [
  { description: "无限保存与分享主题", status: "done" },
  { description: "无限次 AI 生成主题", status: "done" },
  { description: "用 AI 从图片生成主题", status: "done" },
  { description: "优先支持", status: "done" },
  { description: "保存自己的字体与配色", status: "pending" },
];
