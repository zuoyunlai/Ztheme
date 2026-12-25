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

/**
 * 免费额度用完后，每次调用消耗的积分（即刻收积分包，quota_unit=POINT）。
 *
 * 定价与核销共用这一份表：改价只改这里，页面展示、核销金额与补偿口径
 * 不会各说各话。真正的价格与档位仍由支付宝小程序配置，代码只读不写。
 */
export const AI_FEATURE_POINT_COST: Record<AiFeature, number> = {
  "generate-theme": 10,
  "theme-extract": 5,
  "enhance-prompt": 1,
  "audit-explain": 1,
  "suggest-tags": 1,
  "derive-brand": 1,
};

/** 面向用户/账本的功能名，与 AiFeature 一一对应。 */
export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  "generate-theme": "生成主题",
  "theme-extract": "从网页提取主题",
  "enhance-prompt": "润色提示词",
  "audit-explain": "解释审计结果",
  "suggest-tags": "建议主题标签",
  "derive-brand": "推导品牌配色",
};

/** 这个功能归哪一档（用于文案：生成 vs 辅助）。 */
export function aiFeatureTier(feature: AiFeature): "generate" | "helper" {
  return feature === "generate-theme" ? "generate" : "helper";
}

/** 面向用户的免费额度说明（不含付费积分规则）。 */
export function describeAiQuota(feature: AiFeature): string {
  return quotaExhaustedMessage(AI_FEATURE_QUOTA[feature]);
}

/**
 * 传给即刻收 quota.verify 的 consume_reason。
 *
 * 只放功能名：接口上限 256 字符，且明确不要填提示词、用户隐私或业务 JSON。
 */
export function aiFeatureConsumeReason(feature: AiFeature): string {
  return `Ztheme AI：${AI_FEATURE_LABELS[feature]}`;
}
