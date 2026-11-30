import { getEntitlementSnapshot } from "@/lib/entitlements";
import { SubscriptionCheck } from "@/types/subscription";
import { AI_REQUEST_FREE_TIER_LIMIT } from "./constants";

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
export async function validateSubscriptionAndUsage(userId: string): Promise<SubscriptionCheck> {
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

    if (snapshot.freeAiRequestsRemaining <= 0) {
      return {
        canProceed: false,
        isSubscribed: false,
        requestsUsed: snapshot.freeAiRequestsUsed,
        requestsRemaining: 0,
        error: `免费额度已用完（${AI_REQUEST_FREE_TIER_LIMIT} 次）。专业版开放后会在这里说明。`,
      };
    }

    return {
      canProceed: true,
      isSubscribed: false,
      requestsUsed: snapshot.freeAiRequestsUsed,
      requestsRemaining: snapshot.freeAiRequestsRemaining,
    };
  } catch (error) {
    console.error("校验订阅失败：", error);
    throw error;
  }
}
