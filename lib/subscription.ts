import { getEntitlementSnapshot } from "@/lib/entitlements";
import { describeAiQuota, type AiFeature } from "@/lib/ai/features";
import { SubscriptionCheck } from "@/types/subscription";

/**
 * AI 额度的准入判定。
 *
 * 本文件只做编排：真正的权益事实（是否 Pro、到期时间、免费额度已用）
 * 全部来自 lib/entitlements.ts。**不要**在这里或别处自己查 subscription 表——
 * 判定散落多处正是权益分叉的开始。
 *
 * `requestsUsed` 的口径是**免费额度已消耗**，不含订阅期用量。
 * 订阅期用量在「AI 用量」页看（app/settings/usage）。
 */
/**
 * AI 额度的准入判定。
 *
 * `feature` 决定看哪一份额度。改造后额度按功能分档（生成 3 次、辅助各 1 次），
 * 不传 feature 就无法判断——所以这里是**必填**参数。
 *
 * 注意分工：
 * - 本函数做的是**前置提示**（尽早告诉用户「这个功能没额度了」）；
 * - 真正的扣减与并发封顶在 ai-usage-core 的原子操作里，
 *   两者读同一张 ai_feature_quota 表，不会看到两个数。
 */
export async function validateSubscriptionAndUsage(
  userId: string,
  feature: AiFeature
): Promise<SubscriptionCheck> {
  try {
    const snapshot = await getEntitlementSnapshot(userId);

    if (snapshot.tier === "pro") {
      return {
        canProceed: true,
        isSubscribed: true,
        requestsUsed: snapshot.freeAiRequestsUsed,
        requestsRemaining: Infinity, // Unlimited for subscribers
      };
    }

    const quota = snapshot.freeAiByFeature[feature];

    if (!quota || quota.remaining <= 0) {
      return {
        canProceed: false,
        isSubscribed: false,
        requestsUsed: snapshot.freeAiRequestsUsed,
        requestsRemaining: 0,
        error: describeAiQuota(feature),
      };
    }

    return {
      canProceed: true,
      isSubscribed: false,
      requestsUsed: snapshot.freeAiRequestsUsed,
      requestsRemaining: quota.remaining,
    };
  } catch (error) {
    console.error("校验订阅失败：", error);
    throw error;
  }
}
