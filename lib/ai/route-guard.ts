import type { NextRequest } from "next/server";

import {
  recordAIUsageForUser,
  tryConsumeFreeQuota,
  updateAIUsageTokensForUser,
} from "@/lib/ai-usage-core";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";
import { resolvePrivateAccess } from "@/lib/private-access";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId, logError } from "@/lib/shared";
import { validateSubscriptionAndUsage } from "@/lib/subscription";
import {
  RateLimitError,
  SubscriptionRequiredError,
  UnauthorizedError,
} from "@/types/errors";

/**
 * AI 端点的统一入口：会话或 PAT 身份、按用户限流、额度校验。
 *
 * 浏览器走会话；CLI / agent 走 Authorization: Bearer（PAT 或 OAuth）。
 * 所有新 AI 端点都应经过这里，避免出现「不计额度、不限流」的旁路。
 */

export async function resolveAiUserId(req: NextRequest): Promise<string> {
  try {
    return await getCurrentUserId(req);
  } catch (error) {
    if ((error as Error)?.name !== "UnauthorizedError") throw error;
  }

  const access = await resolvePrivateAccess(req);
  if (access) return access.userId;

  throw new UnauthorizedError();
}

export async function startAiRequest(
  req: NextRequest,
  options: { bucket: string; limit?: number }
) {
  const userId = await resolveAiUserId(req);

  const limited = await rateLimit(`${options.bucket}:${userId}`, {
    limit: options.limit ?? 10,
    windowSeconds: 60,
  });
  if (!limited.success) throw new RateLimitError(limited.reset);

  const subscriptionCheck = await validateSubscriptionAndUsage(userId);
  if (!subscriptionCheck.canProceed) {
    throw new SubscriptionRequiredError(subscriptionCheck.error, {
      requestsRemaining: subscriptionCheck.requestsRemaining,
    });
  }

  return { userId, subscriptionCheck };
}

export async function chargeAiRequest(
  userId: string,
  isSubscribed: boolean,
  modelId: string
) {
  const usage = isSubscribed
    ? await recordAIUsageForUser(userId, { modelId })
    : await tryConsumeFreeQuota({
        userId,
        quota: AI_REQUEST_FREE_TIER_LIMIT,
        modelId,
      });

  if (!usage) {
    throw new SubscriptionRequiredError(
      `免费额度已用完（${AI_REQUEST_FREE_TIER_LIMIT} 次）。专业版开放后会在这里说明。`,
      { requestsRemaining: 0 }
    );
  }

  return usage;
}

export async function recordAiTokens(
  userId: string,
  usageId: string,
  usage: { inputTokens?: number; outputTokens?: number } | undefined,
  action: string
) {
  try {
    await updateAIUsageTokensForUser(
      userId,
      usageId,
      usage?.inputTokens ?? 0,
      usage?.outputTokens ?? 0
    );
  } catch (error) {
    logError(error as Error, { action });
  }
}
