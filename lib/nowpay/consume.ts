import cuid from "cuid";
import { and, asc, eq, lt } from "drizzle-orm";

import { db } from "@/db";
import { aiUsage, nowpayConsumption } from "@/db/schema";
import { getDaysSinceEpoch, refundAiUsage } from "@/lib/ai-usage-core";
import {
  AI_FEATURE_LABELS,
  AI_FEATURE_POINT_COST,
  aiFeatureConsumeReason,
  type AiFeature,
} from "@/lib/ai/features";
import { PointsChargeError, SubscriptionRequiredError } from "@/types/errors";
import { pointsInsufficientMessage } from "@/utils/pro-upsell";
import { getNowpayProductId, isNowpayConfigured } from "./config";
import { NOWPAY_METHODS, getNowpayGateway, type NowpayGateway } from "./gateway";
import { createNowpayRequestNo } from "./ids";
import {
  classifyVerifyOutcome,
  type NowpayRaw,
  type NowpayVerifyOutcome,
} from "./types";

export interface ConsumeOptions {
  gateway?: NowpayGateway;
  /** 拿回 PROCESSING/未知后再查几次 quota.refresh（默认 2 次）。 */
  refreshAttempts?: number;
  /** 每次 refresh 之间的等待毫秒数（默认 300）。 */
  refreshDelayMs?: number;
  /**
   * 只回收「创建超过该毫秒数」的 pending 记录，避免与仍在请求内的核销抢跑；
   * 默认 60 秒。测试里可传 0。
   */
  stalePendingMs?: number;
}

async function callSafe(
  gateway: NowpayGateway,
  method: string,
  bizContent: Record<string, unknown>
): Promise<NowpayRaw> {
  try {
    const raw = await gateway.call(method, bizContent);
    return raw && typeof raw === "object" ? raw : { transportError: "EMPTY_RESPONSE" };
  } catch (error) {
    return { transportError: error instanceof Error ? error.name : "UnknownError" };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function markPendingOutcome(
  outRequestNo: string,
  outcome: Extract<NowpayVerifyOutcome, { kind: "processing" | "unknown" }>,
  attempts: number
): Promise<void> {
  const errorCode =
    outcome.kind === "unknown"
      ? (outcome.subCode ?? outcome.transportError ?? "UNKNOWN")
      : "PROCESSING";
  await db
    .update(nowpayConsumption)
    .set({
      lastErrorCode: errorCode.slice(0, 120),
      attempts,
      updatedAt: new Date(),
    })
    .where(and(eq(nowpayConsumption.id, outRequestNo), eq(nowpayConsumption.status, "pending")));
}

/**
 * 核销成功但从没交付给用户（原请求在确认前失败、进程中断，随后对账才发现）：
 * 记一条 points 用量并立刻走 refundAiUsage 的补偿路径，按同功能一次免费额度退还价值。
 */
async function settleUndeliveredSuccess(
  row: typeof nowpayConsumption.$inferSelect,
  outcome: Extract<NowpayVerifyOutcome, { kind: "succeeded" }>,
  now: Date
): Promise<void> {
  const userId = row.userId;
  if (!userId) {
    await db
      .update(nowpayConsumption)
      .set({
        status: "succeeded",
        consumed: outcome.consumed,
        remainingAfter: outcome.remaining,
        confirmedAt: now,
        updatedAt: now,
      })
      .where(eq(nowpayConsumption.id, row.id));
    return;
  }

  const usageId = cuid();
  await db.transaction(async (tx) => {
    await tx
      .update(nowpayConsumption)
      .set({
        status: "succeeded",
        consumed: outcome.consumed,
        remainingAfter: outcome.remaining,
        confirmedAt: now,
        updatedAt: now,
        aiUsageId: usageId,
        lastErrorCode: null,
      })
      .where(eq(nowpayConsumption.id, row.id));
    await tx.insert(aiUsage).values({
      id: usageId,
      userId,
      modelId: row.modelId,
      promptTokens: "0",
      completionTokens: "0",
      daysSinceEpoch: getDaysSinceEpoch(0).toString(),
      createdAt: now,
      tier: "points",
      feature: row.feature,
    });
  });

  // 服务没有交付：退还等值的一次免费额度（refundAiUsage 对 points 档的语义）。
  await refundAiUsage(userId, usageId);
}

export interface ReconcileSummary {
  checked: number;
  compensated: number;
  failed: number;
  pending: number;
}

/**
 * 对账：用原请求号 refresh 该用户的待确认核销。
 *
 * 只处理创建超过 stalePendingMs 的行，避免把仍在当前请求里查询的核销提前补偿。
 * 成功即视为「扣了款但没交付」，按补偿处理；失败落 failed；仍处理中则保留 pending。
 */
export async function reconcilePendingConsumptions(
  userId: string,
  options: ConsumeOptions = {}
): Promise<ReconcileSummary> {
  const gateway = options.gateway ?? getNowpayGateway();
  const cutoff = new Date(Date.now() - (options.stalePendingMs ?? 60_000));
  const rows = await db
    .select()
    .from(nowpayConsumption)
    .where(
      and(
        eq(nowpayConsumption.userId, userId),
        eq(nowpayConsumption.status, "pending"),
        lt(nowpayConsumption.createdAt, cutoff)
      )
    )
    .orderBy(asc(nowpayConsumption.createdAt))
    .limit(5);

  const summary: ReconcileSummary = { checked: rows.length, compensated: 0, failed: 0, pending: 0 };

  for (const row of rows) {
    const raw = await callSafe(gateway, NOWPAY_METHODS.quotaRefresh, {
      out_request_no: row.id,
      out_product_id: row.productId,
      external_buyer_id: row.buyerId,
    });
    const outcome = classifyVerifyOutcome(raw);
    const now = new Date();

    if (outcome.kind === "succeeded") {
      await settleUndeliveredSuccess(row, outcome, now);
      summary.compensated += 1;
      continue;
    }
    if (outcome.kind === "failed") {
      await db
        .update(nowpayConsumption)
        .set({
          status: "failed",
          lastErrorCode: outcome.subCode ?? "CONSUME_FAILED",
          attempts: row.attempts + 1,
          updatedAt: now,
        })
        .where(and(eq(nowpayConsumption.id, row.id), eq(nowpayConsumption.status, "pending")));
      summary.failed += 1;
      continue;
    }
    await markPendingOutcome(row.id, outcome, row.attempts + 1);
    summary.pending += 1;
  }

  return summary;
}

/**
 * 免费额度用完后，用即刻收积分支付本次 AI 调用。
 *
 * 流程：先落 pending 流水（拿到唯一 out_request_no）→ quota.verify → 成功才写
 * ai_usage 并交付；处理中/超时用原号 quota.refresh；确认失败则落 failed。
 * 返回的 ai_usage 行会被路由的失败回退逻辑接住：points 档退的是「同功能一次免费额度」。
 */
export async function chargeAiFeatureWithPoints(
  input: { userId: string; feature: AiFeature; modelId: string },
  options: ConsumeOptions = {}
): Promise<typeof aiUsage.$inferSelect> {
  if (!isNowpayConfigured()) {
    throw new PointsChargeError("积分服务暂时不可用，请稍后再试。", "POINTS_UNAVAILABLE");
  }

  const gateway = options.gateway ?? getNowpayGateway();
  await reconcilePendingConsumptions(input.userId, { ...options, gateway });

  const productId = getNowpayProductId();
  const amount = AI_FEATURE_POINT_COST[input.feature];
  const reason = aiFeatureConsumeReason(input.feature);
  const now = new Date();
  const outRequestNo = createNowpayRequestNo("consume", now);

  await db.insert(nowpayConsumption).values({
    id: outRequestNo,
    userId: input.userId,
    buyerId: input.userId,
    productId,
    feature: input.feature,
    modelId: input.modelId,
    amount,
    reason,
    status: "pending",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });

  let attempts = 1;
  const firstRaw = await callSafe(gateway, NOWPAY_METHODS.quotaVerify, {
    out_request_no: outRequestNo,
    out_product_id: productId,
    external_buyer_id: input.userId,
    amount,
    consume_reason: reason,
  });
  let outcome: NowpayVerifyOutcome = classifyVerifyOutcome(firstRaw);

  const refreshAttempts = options.refreshAttempts ?? 2;
  const refreshDelayMs = options.refreshDelayMs ?? 300;
  for (
    let i = 0;
    i < refreshAttempts && (outcome.kind === "processing" || outcome.kind === "unknown");
    i += 1
  ) {
    if (refreshDelayMs > 0) await sleep(refreshDelayMs);
    attempts += 1;
    const refreshRaw = await callSafe(gateway, NOWPAY_METHODS.quotaRefresh, {
      out_request_no: outRequestNo,
      out_product_id: productId,
      external_buyer_id: input.userId,
    });
    outcome = classifyVerifyOutcome(refreshRaw);
  }

  const finishedAt = new Date();

  if (outcome.kind === "succeeded") {
    const usageId = cuid();
    const created = await db.transaction(async (tx) => {
      const updated = await tx
        .update(nowpayConsumption)
        .set({
          status: "succeeded",
          consumed: outcome.consumed,
          remainingAfter: outcome.remaining,
          attempts,
          confirmedAt: finishedAt,
          updatedAt: finishedAt,
          aiUsageId: usageId,
          lastErrorCode: null,
        })
        .where(
          and(eq(nowpayConsumption.id, outRequestNo), eq(nowpayConsumption.status, "pending"))
        )
        .returning({ id: nowpayConsumption.id });
      if (updated.length === 0) {
        throw new Error("积分核销流水状态异常：确认成功时记录已不在 pending");
      }
      const [usage] = await tx
        .insert(aiUsage)
        .values({
          id: usageId,
          userId: input.userId,
          modelId: input.modelId,
          promptTokens: "0",
          completionTokens: "0",
          daysSinceEpoch: getDaysSinceEpoch(0).toString(),
          createdAt: finishedAt,
          tier: "points",
          feature: input.feature,
        })
        .returning();
      if (!usage) throw new Error("AI 用量写入失败");
      return usage;
    });
    return created;
  }

  if (outcome.kind === "failed") {
    const errorCode =
      outcome.subCode ?? (outcome.reason === "insufficient" ? "NOW_PAY_QUOTA_INSUFFICIENT" : "CONSUME_FAILED");
    await db
      .update(nowpayConsumption)
      .set({
        status: "failed",
        attempts,
        lastErrorCode: errorCode.slice(0, 120),
        updatedAt: finishedAt,
      })
      .where(and(eq(nowpayConsumption.id, outRequestNo), eq(nowpayConsumption.status, "pending")));

    // 余额不足可能通过业务错误码或 consume_status=FAILED 表达；
    // 没有具体 sub_code 的 FAILED 也按「可能余额不足」引导购买，但绝不算成功。
    if (outcome.reason === "insufficient" || !outcome.subCode) {
      throw new SubscriptionRequiredError(
        pointsInsufficientMessage(amount, AI_FEATURE_LABELS[input.feature]),
        {
          requestsRemaining: 0,
          reason: "points_insufficient",
          feature: input.feature,
          requiredPoints: amount,
        }
      );
    }
    throw new PointsChargeError("积分核销未成功，本次没有扣分，请稍后重试。", "POINTS_UNAVAILABLE", {
      feature: input.feature,
    });
  }

  await markPendingOutcome(outRequestNo, outcome, attempts);
  throw new PointsChargeError(
    "积分核销正在处理中，请稍后重试。本次不会重复扣分。",
    "POINTS_PENDING",
    { feature: input.feature }
  );
}
