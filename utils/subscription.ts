import { AI_GENERATE_FREE_LIMIT, MAX_FREE_THEMES } from "@/lib/constants";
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
  { description: "完整的主题定制", status: "done" },
  { description: `AI 生成主题 ${AI_GENERATE_FREE_LIMIT} 次`, status: "done" },
  { description: `最多保存与分享 ${MAX_FREE_THEMES} 套主题`, status: "done" },
  { description: "用 AI 从图片生成主题", status: "done" },
  { description: "通过 CSS 变量导入主题", status: "done" },
  { description: "通过 CSS 变量导出主题", status: "done" },
  { description: "通过 Shadcn Registry 命令导出主题", status: "done" },
  { description: "对比度检查与 verified 徽章", status: "done" },
  { description: "命令行工具 ztheme-cli 与 CI 审计", status: "done" },
];

/**
 * Pro 权益。
 *
 * 只有前两条是**已经实现且可执行**的（解除主题数与 AI 额度上限）；
 * 其余标 pending，等对应的判定真的落地再改成 done。
 */
export const PRO_SUB_FEATURES: Feature[] = [
  { description: "无限保存与分享主题", status: "done" },
  { description: "无限次 AI 生成主题", status: "done" },
  { description: "团队工作区与统一规则策略", status: "pending" },
  { description: "保存自己的字体与配色", status: "pending" },
];
