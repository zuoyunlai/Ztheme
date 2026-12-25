import { AI_GENERATE_FREE_LIMIT } from "@/lib/constants";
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

  const { isSubscribed, requestsUsed, requestsRemaining, byFeature } = payload as Record<
    string,
    unknown
  >;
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
    // 按功能分档的明细：形状不对就整份丢弃（宁可少信息，也不要半个数字）
    byFeature: parseByFeature(byFeature),
  };
}

function parseByFeature(
  value: unknown
): Record<string, { used: number; limit: number; remaining: number }> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const result: Record<string, { used: number; limit: number; remaining: number }> = {};
  for (const [feature, quota] of Object.entries(value as Record<string, unknown>)) {
    if (!quota || typeof quota !== "object") continue;
    const { used, limit, remaining } = quota as Record<string, unknown>;
    if (
      typeof used !== "number" ||
      typeof limit !== "number" ||
      typeof remaining !== "number"
    ) {
      continue;
    }
    result[feature] = { used, limit, remaining };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * 权益清单必须与代码里的实际判定一一对应。
 *
 * 规则：**每一条 status:"done" 都必须能指向一行可执行判定**（lib/entitlements.ts
 * 或 lib/ai-usage-core.ts 里的某个分支）。做不到的，要么标 pending，要么移到免费版。
 *
 * 「用 AI 从图片生成主题」原先挂在 Pro 且标 done，但代码里从未对图片生成做过订阅判定
 * （只有 MAX_IMAGE_FILES 这个上传数量上限），等于承诺了一个不存在的权益——
 * 已降级到免费版。
 */
export const FREE_SUB_FEATURES: Feature[] = [
  { description: "完整的主题定制与实时预览", status: "done" },
  { description: "保存与分享主题不限量", status: "done" },
  { description: `AI 生成主题免费 ${AI_GENERATE_FREE_LIMIT} 次（支持文字或图片）`, status: "done" },
  { description: "润色、网页提取、审计解释、标签建议、品牌推导各 1 次免费体验", status: "done" },
  { description: "通过 CSS 变量导入与导出主题", status: "done" },
  { description: "通过 Shadcn Registry 命令导出主题", status: "done" },
  { description: "对比度检查与 verified 徽章", status: "done" },
  { description: "命令行工具 ztheme-cli 与 CI 审计", status: "done" },
];

/**
 * 积分包说明（购买引导弹窗用）。
 *
 * 每条都必须对应真实可执行的判定：AI_FEATURE_POINT_COST 与免费额度表；
 * 价格与档位本身由支付宝小程序配置，不在这里写死。
 */
export const AI_CREDIT_FEATURES: Feature[] = [
  { description: "生成主题 10 积分/次", status: "done" },
  { description: "从网页提取主题 5 积分/次", status: "done" },
  { description: "润色提示词、解释审计、建议标签、推导品牌各 1 积分/次", status: "done" },
  { description: "先扣免费额度，用完才扣积分；积分可加购累加", status: "done" },
  { description: "主题编辑、保存、导出与对比度校验始终免费", status: "done" },
];
