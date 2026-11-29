import { getAllTimeRequestCount } from "@/lib/ai-usage-core";
import { SubscriptionCheck } from "@/types/subscription";
import { AI_REQUEST_FREE_TIER_LIMIT } from "./constants";
import { db } from "@/db";
import type { DbExecutor } from "@/db";
import { subscription } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";

export async function getMyActiveSubscription(
  userId: string,
  executor: DbExecutor = db
): Promise<typeof subscription.$inferSelect | null> {
  const sub = await executor
    .select()
    .from(subscription)
    .where(and(eq(subscription.userId, userId), eq(subscription.status, "active")))
    .orderBy(desc(subscription.createdAt))
    .limit(1);
  return sub[0];
}

export async function validateSubscriptionAndUsage(userId: string): Promise<SubscriptionCheck> {
  try {
    const [activeSubscription, requestsUsed] = await Promise.all([
      getMyActiveSubscription(userId),
      getAllTimeRequestCount(userId),
    ]);

    // 支付接入前没有订阅写入方；未来换成其它支付渠道时，只要写入 active 记录即可
    const isSubscribed = !!activeSubscription;

    if (isSubscribed) {
      return {
        canProceed: true,
        isSubscribed: true,
        requestsUsed,
        requestsRemaining: Infinity, // Unlimited for subscribers
      };
    }

    const requestsRemaining = Math.max(0, AI_REQUEST_FREE_TIER_LIMIT - requestsUsed);
    const canProceed = requestsUsed < AI_REQUEST_FREE_TIER_LIMIT;

    if (!canProceed) {
      return {
        canProceed: false,
        isSubscribed: false,
        requestsUsed,
        requestsRemaining: 0,
        error: `You've reached your free limit of ${AI_REQUEST_FREE_TIER_LIMIT} requests. Please upgrade to continue.`,
      };
    }

    return {
      canProceed: true,
      isSubscribed: false,
      requestsUsed,
      requestsRemaining,
    };
  } catch (error) {
    console.error("校验订阅失败：", error);
    throw error;
  }
}
