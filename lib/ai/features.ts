import { AI_GENERATE_FREE_LIMIT, AI_HELPER_FREE_LIMIT } from "@/lib/constants";
import { quotaExhaustedMessage } from "@/utils/pro-upsell";

/**
 * 会消耗 AI 额度的功能。
 *
 * 新增一个 AI 端点时，这个联合类型与下面的配额表必须同步更新——
 * scripts/check-ai-endpoints.mjs 会检查端点是否声明了 feature。
 */
export type AiFeature =
  | "generate-theme"
  | "enhance-prompt"
  | "audit-explain"
  | "theme-extract"
  | "suggest-tags"
  | "derive-brand";

/**
 * 每个功能的免费额度。
 *
 * ⚠️ 成本与配额是**反向**的：`generate-theme` 是最贵的（最多 5 步工具调用），
 * 却被给了最多的免费次数；辅助功能便宜，只给 1 次。
 * 这是有意的产品取舍——生成是核心价值，用户必须试够才知道值不值；
 * 辅助功能是补充，1 次体验足够让用户知道它存在。
 * 若将来成本失控，优先调低 AI_GENERATE_FREE_LIMIT，而不是砍辅助功能。
 */
export const AI_FEATURE_QUOTA: Record<AiFeature, number> = {
  "generate-theme": AI_GENERATE_FREE_LIMIT,
  "enhance-prompt": AI_HELPER_FREE_LIMIT,
  "audit-explain": AI_HELPER_FREE_LIMIT,
  "theme-extract": AI_HELPER_FREE_LIMIT,
  "suggest-tags": AI_HELPER_FREE_LIMIT,
  "derive-brand": AI_HELPER_FREE_LIMIT,
};

/** 这个功能归哪一档（用于文案：生成 vs 辅助）。 */
export function aiFeatureTier(feature: AiFeature): "generate" | "helper" {
  return feature === "generate-theme" ? "generate" : "helper";
}

/** 面向用户的额度说明。 */
export function describeAiQuota(feature: AiFeature): string {
  return quotaExhaustedMessage(AI_FEATURE_QUOTA[feature]);
}
