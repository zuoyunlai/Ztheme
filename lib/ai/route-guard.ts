import type { NextRequest } from "next/server";
import { headers } from "next/headers";

import {
  recordAIUsageForUser,
  refundAiUsage,
  tryConsumeFeatureQuota,
  updateAIUsageTokensForUser,
} from "@/lib/ai-usage-core";
import type { AiFeature } from "@/lib/ai/features";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { parseBearer } from "@/lib/bearer";
import { resolvePrivateAccess } from "@/lib/private-access";
import { oauthScopesToCapabilities, resolveUserFromBearerToken } from "@/lib/oauth";
import { looksLikeThemeAccessToken, themeTokenHasScope } from "@/lib/theme-access-token";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId, logError } from "@/lib/shared";
import { chargeAiFeatureWithPoints } from "@/lib/nowpay/consume";
import { RateLimitError, UnauthorizedError } from "@/types/errors";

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

/** 取出 Bearer 令牌本体（统一解析，大小写不敏感）。 */
function readBearerToken(header: string | null): string | null {
  return parseBearer(header);
}

/**
 * 解析「能当 AI 身份」的凭据。
 *
 * 三套凭据体系，各判各的，但在这里汇合成同一个能力语义：
 *
 * 1. **浏览器会话** —— 用户在页面上直接用 AI 生成。
 * 2. **theme-access 令牌**（PAT / 短时链接）—— 需带 `ai` 能力。
 *    R-02 修的就是这一类：「1 小时只读链接令牌」放进 Authorization 头
 *    就能消耗额度、调模型、写库——凭据的读写语义没落在令牌格式层。
 * 3. **OAuth 访问令牌** —— 需带 `ai:use` 作用域。
 *    OAuth 与 theme-access 是两套体系，作用域名字也不同；
 *    不做映射的话，AI 端点会既不接受 PAT 也不接受 OAuth，
 *    第三方应用就彻底用不了 AI 能力。
 *
 * 判定只看「能力」，不看凭据来自哪套体系——这是让两套体系能互通的关键。
 */
export async function resolveAiUserId(req: NextRequest): Promise<string> {
  try {
    return await getCurrentUserId(req);
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error;
  }

  // Bearer 凭据按**格式**分流，避免拿 OAuth 令牌去查 theme_access_token 表
  // （那种查库必然落空，还会让 OAuth 的可用性依赖另一张表的健康）。
  const bearer = readBearerToken(req.headers.get("authorization"));
  if (bearer) {
    if (looksLikeThemeAccessToken(bearer)) {
      // theme-access 体系：PAT（zpat_ 前缀）或签名令牌（v1./v2. 开头）
      const access = await resolvePrivateAccess(req);
      if (access && themeTokenHasScope(access.scope, "ai")) return access.userId;
    } else {
      // OAuth 体系：需要 ai:use 作用域
      const oauthToken = await resolveUserFromBearerToken(req.headers.get("authorization"));
      if (oauthToken && oauthScopesToCapabilities(oauthToken.scopes).includes("ai")) {
        return oauthToken.userId;
      }
    }
  }

  throw new UnauthorizedError();
}

export async function startAiRequest(
  req: NextRequest,
  options: { bucket: string; feature: AiFeature; limit?: number; ipLimit?: number }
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

  // 不在这里拦截「免费额度用完」：积分包模式下免费额度用完后会尝试用积分支付，
  // 真正的扣减（免费额度原子占用 / 积分核销）统一交由下面的 chargeAiRequest 完成。
  // 这样无效请求会在进入扣费前被 400 拦下，也不会多打一次远程余额查询。
  const snapshot = await getEntitlementSnapshot(userId);
  const featureQuota = snapshot.freeAiByFeature[options.feature];
  const subscriptionCheck = {
    canProceed: true,
    isSubscribed: snapshot.tier === "pro",
    requestsUsed: featureQuota.used,
    requestsRemaining: snapshot.tier === "pro" ? Infinity : featureQuota.remaining,
    byFeature: snapshot.freeAiByFeature,
  };
  return { userId, subscriptionCheck };
}

/**
 * 为一次 AI 调用扣费。
 *
 * 顺序固定：历史专业版权益（不扣）→ 按功能分档的免费额度（原子占用）→
 * 即刻收积分核销（按功能积分价，amount 来自 AI_FEATURE_POINT_COST）。
 * 免费额度用完且积分不足时抛 SubscriptionRequiredError（402），
 * 积分核销结果未知时抛 PointsChargeError（503，待确认），都不会放行模型调用。
 *
 * `feature` 必须由调用方显式传入——不传就无法分档。
 */
export async function chargeAiRequest(
  userId: string,
  isSubscribed: boolean,
  modelId: string,
  feature: AiFeature
) {
  if (isSubscribed) {
    return recordAIUsageForUser(userId, { modelId });
  }

  const freeUsage = await tryConsumeFeatureQuota({ userId, feature, modelId });
  if (freeUsage) return freeUsage;

  return chargeAiFeatureWithPoints({ userId, feature, modelId });
}

/**
 * 包一次模型调用：**失败就把刚才占用的额度原样退回**。
 *
 * 额度是「先占后调」的（客户端中途断开也计费，防刷流），但这覆盖不了
 * 服务端失败——provider 超时、5xx、schema 校验不通过时，用户既没拿到
 * 结果又被扣掉一次免费额度。免费额度只有几次（生成 3 次、辅助各 1 次），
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

/** 客户端主动中断（AI SDK 的 AbortError / ResponseAborted）。 */
export function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "AbortError" || error.name === "ResponseAborted")
  );
}

/**
 * 流式调用失败时的退额。
 *
 * 客户端主动中断**不**退：那是「先占后调」要防的刷流场景。
 * 服务端错误（provider 5xx / 流中断）才退。
 *
 * 返回 Promise 而不是 fire-and-forget：AI SDK 的 onError 支持异步回调，
 * 调用方 await 它，退额失败才能被日志看见；之前 `void` 掉之后，
 * 若事务回滚，用户永远不知道自己被白扣了。
 */
export async function refundAiUsageOnStreamError(
  userId: string,
  usageId: string,
  error: unknown
): Promise<void> {
  if (isAbortError(error)) return;
  try {
    await refundAiUsage(userId, usageId);
  } catch (refundError) {
    logError(refundError as Error, { action: "refundAiUsage", userId, usageId });
  }
}

export async function recordAiTokens(
  userId: string,
  usageId: string,
  usage: { inputTokens?: number; outputTokens?: number } | undefined,
  action: string,
  context: Record<string, unknown> = {}
) {
  try {
    await updateAIUsageTokensForUser(
      userId,
      usageId,
      usage?.inputTokens ?? 0,
      usage?.outputTokens ?? 0
    );
  } catch (error) {
    logError(error as Error, { ...context, action });
  }
}

/**
 * 流式路由统一的 onError / onEnd 回调。
 *
 * 流式阶段的错误不会回到外层 catch：这里显式上报、退额（abort 除外），
 * 结束时回填 token 用量。所有 streamText 路由共用这一份，避免规则分叉。
 */
export function createAiStreamCallbacks(options: {
  userId: string;
  usageId: string;
  action: string;
  route: string;
}) {
  const { userId, usageId, action, route } = options;
  return {
    onError: async ({ error }: { error: unknown }) => {
      if (isAbortError(error)) return;
      logError(error as Error, { action: `${action}-stream`, route });
      await refundAiUsageOnStreamError(userId, usageId, error);
    },
    onEnd: async ({
      totalUsage,
    }: {
      totalUsage: { inputTokens?: number; outputTokens?: number } | undefined;
    }) => {
      await recordAiTokens(userId, usageId, totalUsage, "updateAIUsageTokens", { route });
    },
  };
}
