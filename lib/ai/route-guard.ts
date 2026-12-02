import type { NextRequest } from "next/server";
import { headers } from "next/headers";

import {
  recordAIUsageForUser,
  refundAiUsage,
  tryConsumeFreeQuota,
  updateAIUsageTokensForUser,
} from "@/lib/ai-usage-core";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";
import { resolvePrivateAccess } from "@/lib/private-access";
import { themeTokenHasScope } from "@/lib/theme-access-token";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId, logError } from "@/lib/shared";
import { validateSubscriptionAndUsage } from "@/lib/subscription";
import { RateLimitError, SubscriptionRequiredError, UnauthorizedError } from "@/types/errors";

/**
 * AI 端点的统一入口：会话或 PAT 身份、按用户限流、额度校验。
 *
 * 浏览器走会话；CLI / agent 走 Authorization: Bearer（PAT 或 OAuth）。
 * 所有新 AI 端点都应经过这里，避免出现「不计额度、不限流」的旁路。
 *
 * R-06 之后这条注释升级为**强制**：scripts/check-ai-endpoints.mjs 会静态
 * 检查 app/api 下所有 AI 端点，发现直接 import getCurrentUserId 或自己
 * 扣费就判失败。
 */

export async function resolveAiUserId(req: NextRequest): Promise<string> {
  try {
    return await getCurrentUserId(req);
  } catch (error) {
    if ((error as Error)?.name !== "UnauthorizedError") throw error;
  }

  // R-02：只有带 `ai` scope 的令牌能当 AI 身份。
  // 「1 小时只读链接令牌」放进 Authorization 头就能消耗额度、调模型、
  // 写库——那是改动前的漏洞：凭据的读写语义没落在令牌格式层。
  const access = await resolvePrivateAccess(req);
  if (access && themeTokenHasScope(access.scope, "ai")) return access.userId;

  throw new UnauthorizedError();
}

export async function startAiRequest(
  req: NextRequest,
  options: { bucket: string; limit?: number; ipLimit?: number }
) {
  const userId = await resolveAiUserId(req);

  // 开发环境不限流：与改动前 generate-theme / enhance-prompt 的行为一致
  // （那两个端点原来就是 `process.env.NODE_ENV !== "development"` 才限流）。
  // 限流是防线上滥用与控成本的闸门，开发期反复调 AI 是正常调试动作。
  if (process.env.NODE_ENV !== "development") {
    // 用户维度：防止单个账号高频调用。这是主闸门。
    const limited = await rateLimit(
      `${options.bucket}:${userId}`,
      { limit: options.limit ?? 10, windowSeconds: 60 },
      { failClosed: true }
    );
    if (!limited.success) throw new RateLimitError(limited.reset);

    // IP 维度（可选）：用户维度挡不住「一个账号多出口 IP」，
    // 也给同账号多端并发留一道闸。
    // R-05：取不到**可信** IP 时直接跳过这一维——把所有请求塞进一个
    // 共享桶会误伤所有正常用户，而用户维度仍然在生效。
    if (options.ipLimit) {
      const ip = clientIp(await headers());
      if (ip) {
        const ipLimited = await rateLimit(
          `${options.bucket}:ip:${ip}`,
          { limit: options.ipLimit, windowSeconds: 60 },
          { failClosed: true }
        );
        if (!ipLimited.success) throw new RateLimitError(ipLimited.reset);
      }
    }
  }

  const subscriptionCheck = await validateSubscriptionAndUsage(userId);
  if (!subscriptionCheck.canProceed) {
    throw new SubscriptionRequiredError(subscriptionCheck.error, {
      requestsRemaining: subscriptionCheck.requestsRemaining,
    });
  }

  return { userId, subscriptionCheck };
}

export async function chargeAiRequest(userId: string, isSubscribed: boolean, modelId: string) {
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

/**
 * 包一次模型调用：**失败就把刚才占用的额度原样退回**。
 *
 * 额度是「先占后调」的（客户端中途断开也计费，防刷流），但这覆盖不了
 * 服务端失败——provider 超时、5xx、schema 校验不通过时，用户既没拿到
 * 结果又被扣掉一次免费额度。免费额度只有 AI_REQUEST_FREE_TIER_LIMIT 次，
 * 这种白扣会直接劝退付费转化。
 */
export async function runAiCall<T>(
  userId: string,
  usage: { id: string },
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    await refundAiUsage(userId, usage.id).catch(() => undefined);
    throw error;
  }
}

/**
 * 流式调用失败时的退额。
 *
 * 客户端主动中断**不**退：那是「先占后调」要防的刷流场景。
 * 服务端错误（provider 5xx / 流中断）才退。
 */
export function refundAiUsageOnStreamError(userId: string, usageId: string, error: unknown): void {
  if (error instanceof Error && (error.name === "AbortError" || error.name === "ResponseAborted")) {
    return;
  }
  void refundAiUsage(userId, usageId).catch(() => undefined);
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
