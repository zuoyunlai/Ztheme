import { randomUUID } from "node:crypto";
import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { aiFeatureQuota, aiUsage } from "@/db/schema";
import { AI_FEATURE_QUOTA, type AiFeature } from "@/lib/ai/features";
import { ValidationError } from "@/types/errors";

/**
 * AI 用量的内部写路径。
 *
 * 这些函数接受调用方传入的 userId，因此**不能**出现在 "use server" 模块里：
 * 一旦被注册成 Server Action，客户端就能拿别人的 userId 烧额度或改用量。
 * 身份由 API 路由校验会话/Bearer 后显式传入。
 */

const recordUsageSchema = z.object({
  promptTokens: z.number().min(0).default(0),
  completionTokens: z.number().min(0).default(0),
  modelId: z.string(),
});

export const getDaysSinceEpoch = (daysAgo: number = 0) =>
  Math.floor(Date.now() / (24 * 60 * 60 * 1000)) - daysAgo;

/**
 * N 天统计窗口的起始日。窗口包含今天，所以起点是 N-1 天前；
 * 直接用 N 天前会数成 N+1 个日桶，标题写「最近 7 天」却多算一天。
 */
export const getUsageWindowStartDay = (days: number) => getDaysSinceEpoch(Math.max(0, days - 1));

/**
 * 用量行在表里可能出现的档位。
 *
 * - `free`：占用了某档免费额度（对应 ai_feature_quota 的一行）
 * - `pro` ：订阅期用量，只记流水，不占额度
 * - `refunded`：这次调用占过额度但**没有成功**，额度已原样退回。
 *   保留这一行而不是删掉：它证明「确实发起过一次调用」，
 *   将来排查「用户说他扣了额度」时能对上账。
 */
export type UsageTier = "free" | "pro";
export type UsageRowTier = UsageTier | "refunded";

/**
 * 订阅期用量：只记流水，**不占**免费额度。
 *
 * 额度判定与扣减的真源是 ai_feature_quota（按功能分档），
 * 旧的 user.ai_requests_used 计数器已不再参与任何判定。
 */
export async function recordAIUsageForUser(
  userId: string,
  input: { modelId: string; promptTokens?: number; completionTokens?: number }
) {
  const validation = recordUsageSchema.safeParse(input);
  if (!validation.success) {
    throw new ValidationError("Invalid usage data", validation.error.format());
  }

  const id = randomUUID();
  const createdAt = new Date();
  const daysSinceEpoch = getDaysSinceEpoch(0).toString();

  const [insertedUsage] = await db
    .insert(aiUsage)
    .values({
      id,
      userId,
      modelId: validation.data.modelId,
      promptTokens: String(validation.data.promptTokens ?? 0),
      completionTokens: String(validation.data.completionTokens ?? 0),
      daysSinceEpoch,
      createdAt,
      tier: "pro",
      feature: null,
    })
    .returning();

  if (!insertedUsage) {
    throw new Error("AI 用量写入失败：当前用户不存在");
  }
  return insertedUsage;
}

/**
 * 流结束后回填 token 计量。
 *
 * 请求计数在进入生成前就已写入，这里只补 token，
 * 避免「客户端中断 → onFinish 不跑 → 这次请求不占额度」的绕过。
 */
export async function updateAIUsageTokensForUser(
  userId: string,
  id: string,
  promptTokens: number,
  completionTokens: number
) {
  const [updated] = await db
    .update(aiUsage)
    .set({
      promptTokens: Math.max(0, Math.floor(promptTokens)).toString(),
      completionTokens: Math.max(0, Math.floor(completionTokens)).toString(),
    })
    .where(and(eq(aiUsage.id, id), eq(aiUsage.userId, userId)))
    .returning({ id: aiUsage.id });

  return updated;
}

/**
 * 按功能占用免费额度。
 *
 * 与旧的「单一计数器」不同：这是**每个功能一份**额度，所以不能再靠
 * `user.ai_requests_used` 那一列的 `+ 1` 来串行化。
 *
 * 用一条 `INSERT ... ON CONFLICT DO UPDATE ... WHERE used < quota` 完成：
 * - 行不存在 → 插入 used=1（首次调用总是放行）
 * - 行存在 → 冲突走 DO UPDATE，只有 `used < quota` 时才真的 +1
 * - 不满足 WHERE 时不更新、RETURNING 为空 → 判定为超额
 *
 * 这条语句是原子的：ON CONFLICT 的 DO UPDATE 会锁住该行，同一用户
 * 同一功能的并发请求被数据库串行化，不会出现「两个请求都读到 4 < 5」。
 * 不能改成「先 count 再 insert」——并发语句会读到同一快照，仍然超额。
 */
export async function tryConsumeFeatureQuota(input: {
  userId: string;
  feature: AiFeature;
  /** 不传则用 AI_FEATURE_QUOTA 里的默认值 */
  quota?: number;
  modelId: string;
}) {
  const quota = input.quota ?? AI_FEATURE_QUOTA[input.feature];
  const id = randomUUID();
  const createdAt = new Date();
  const daysSinceEpoch = getDaysSinceEpoch(0).toString();

  // 配额与用量行必须同事务：分两步写的话，第二步失败就会留下
  // 「额度扣了、却找不到可退还的用量行」——用户白丢一次额度。
  return db.transaction(async (tx) => {
    const [quotaRow] = await tx
      .insert(aiFeatureQuota)
      .values({
        userId: input.userId,
        feature: input.feature,
        used: 1,
        updatedAt: createdAt,
      })
      .onConflictDoUpdate({
        target: [aiFeatureQuota.userId, aiFeatureQuota.feature],
        set: {
          used: sql`${aiFeatureQuota.used} + 1`,
          updatedAt: createdAt,
        },
        // 关键：超额时这条 UPDATE 不执行，RETURNING 为空
        setWhere: sql`${aiFeatureQuota.used} < ${quota}`,
      })
      .returning({ used: aiFeatureQuota.used });

    if (!quotaRow) return null;

    // 记账：写一条 free 档用量行，便于统计与退款定位
    const [insertedUsage] = await tx
      .insert(aiUsage)
      .values({
        id,
        userId: input.userId,
        modelId: input.modelId,
        promptTokens: "0",
        completionTokens: "0",
        daysSinceEpoch,
        createdAt,
        tier: "free",
        feature: input.feature,
      })
      .returning();

    return insertedUsage ?? null;
  });
}

/**
 * 退还一次失败的 AI 调用所占用的额度。
 *
 * 存在的理由：额度是**先占后调**的（见 tryConsumeFeatureQuota 的注释），
 * 这样客户端中途断开也照样计费、防止刷流。但「先占后调」覆盖不了
 * **服务端失败**——provider 超时、5xx、schema 校验不通过，
 * 用户既没拿到结果、又被扣掉一次免费额度。免费额度只有几次，
 * 这种白扣会直接劝退付费转化。
 *
 * 语义：
 * - 只回退**按功能分档**的那一份额度（ai_feature_quota）；
 *   订阅期用量本来就没占额度，只把行标成 refunded 以便统计排除；
 * - 幂等：行已是 refunded 时不再命中，额度不会被减第二次；
 * - 计数器的下限是 0，重复退额不会把它减成负数。
 */
export async function refundAiUsage(userId: string, usageId: string): Promise<boolean> {
  // 标记行与减额度必须在同一事务里：先前是两条独立语句，若进程在
  // 「行已标 refunded、额度还没减」之间退出，这次失败额度就永久丢失，
  // 而幂等条件又让重试无法命中——用户白扣一次。
  return db.transaction(async (tx) => {
    const [marked] = await tx
      .update(aiUsage)
      .set({ tier: "refunded" })
      .where(
        and(eq(aiUsage.id, usageId), eq(aiUsage.userId, userId), ne(aiUsage.tier, "refunded"))
      )
      .returning({ feature: aiUsage.feature });

    // 并发退额时，后到的一条会等行锁；拿到锁后条件中的
    // tier <> 'refunded' 已不成立，UPDATE 命中 0 行，额度不会被减第二次。
    if (!marked) return false;

    // 订阅期用量的 feature 为 null，本来就没占过额度，不该减。
    if (marked.feature) {
      await tx
        .update(aiFeatureQuota)
        .set({
          used: sql`GREATEST(0, ${aiFeatureQuota.used} - 1)`,
          updatedAt: new Date(),
        })
        .where(
          and(eq(aiFeatureQuota.userId, userId), eq(aiFeatureQuota.feature, marked.feature))
        );
    }

    return true;
  });
}

export async function getAllTimeRequestCount(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(aiUsage)
    // refunded 是失败的调用，不该计入用户的请求总数
    .where(and(eq(aiUsage.userId, userId), ne(aiUsage.tier, "refunded")));

  return result[0]?.count ?? 0;
}

/** 窗口内按模型聚合用量；退款行按「用户没发起过请求」排除。 */
export async function getModelUsageForUser(userId: string, sinceDay: number) {
  return db
    .select({
      modelId: aiUsage.modelId,
      requests: count(),
      promptTokens: sql<string>`coalesce(sum((${aiUsage.promptTokens})::int), 0)`,
      completionTokens: sql<string>`coalesce(sum((${aiUsage.completionTokens})::int), 0)`,
    })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.userId, userId),
        gte(aiUsage.daysSinceEpoch, sinceDay.toString()),
        ne(aiUsage.tier, "refunded")
      )
    )
    .groupBy(aiUsage.modelId);
}

/** 用量页的统计窗口。 */
export type UsageTimeframe = "1d" | "7d" | "30d";

export type UsageChartDataPoint = {
  daysSinceEpoch?: number;
  hoursSinceEpoch?: number;
  date: string;
  totalRequests: number;
};

/**
 * 窗口内用户发起的请求数。
 *
 * 1d 按「最近 24 小时」而不是按天桶——按天桶会滑成两天，跟小时图对不上。
 */
export async function countUsageRequestsForUser(
  userId: string,
  timeframe: UsageTimeframe
): Promise<number> {
  const days = timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
  const windowFilter =
    timeframe === "1d"
      ? gte(aiUsage.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))
      : gte(aiUsage.daysSinceEpoch, getUsageWindowStartDay(days).toString());

  // 只要数量：让数据库数，别把整段历史拉回应用层
  const [row] = await db
    .select({ requests: count() })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.userId, userId),
        windowFilter,
        // refunded 是失败并已退还额度的调用，不计入用户发起的请求数
        ne(aiUsage.tier, "refunded")
      )
    );

  return Number(row?.requests ?? 0);
}

/** 用量图表：1d 按小时分桶，7d/30d 按天分桶（在数据库里聚合，只取回桶数行）。 */
export async function getUsageChartDataForUser(
  userId: string,
  timeframe: UsageTimeframe
): Promise<UsageChartDataPoint[]> {
  // For 1d, we want hourly granularity
  if (timeframe === "1d") {
    const hours = 24;
    const startTime = Date.now() - hours * 60 * 60 * 1000;

    const rows = await db
      .select({
        hour: sql<number>`floor(extract(epoch from ${aiUsage.createdAt}) / 3600)`,
        total: count(),
      })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.userId, userId),
          gte(aiUsage.createdAt, new Date(startTime)),
          ne(aiUsage.tier, "refunded")
        )
      )
      .groupBy(sql`floor(extract(epoch from ${aiUsage.createdAt}) / 3600)`);

    const byHour = new Map(rows.map((r) => [Number(r.hour), Number(r.total)]));

    const chartData: UsageChartDataPoint[] = [];
    for (let i = hours - 1; i >= 0; i -= 1) {
      const hourStart = Date.now() - i * 60 * 60 * 1000;
      const hoursSinceEpoch = Math.floor(hourStart / (60 * 60 * 1000));

      chartData.push({
        hoursSinceEpoch,
        date: new Date(hourStart).toISOString(),
        totalRequests: byHour.get(hoursSinceEpoch) ?? 0,
      });
    }

    return chartData;
  }

  // Daily logic for 7d and 30d
  const days = timeframe === "7d" ? 7 : 30;
  const startDay = getUsageWindowStartDay(days);

  const rows = await db
    .select({ day: aiUsage.daysSinceEpoch, total: count() })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.userId, userId),
        gte(aiUsage.daysSinceEpoch, startDay.toString()),
        ne(aiUsage.tier, "refunded")
      )
    )
    .groupBy(aiUsage.daysSinceEpoch);

  const byDay = new Map(rows.map((r) => [Number(r.day), Number(r.total)]));

  const chartData: UsageChartDataPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const daysSince = getDaysSinceEpoch(i);

    chartData.push({
      daysSinceEpoch: daysSince,
      date: new Date(daysSince * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      totalRequests: byDay.get(daysSince) ?? 0,
    });
  }

  return chartData;
}

/** 指定模型的窗口用量（含 token 明细）。 */
export async function getDetailedUsageForUser(
  userId: string,
  timeframe: UsageTimeframe,
  modelId: string
): Promise<{
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}> {
  const days = timeframe === "1d" ? 1 : timeframe === "7d" ? 7 : 30;
  const windowFilter =
    timeframe === "1d"
      ? gte(aiUsage.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))
      : gte(aiUsage.daysSinceEpoch, getUsageWindowStartDay(days).toString());

  const [row] = await db
    .select({
      requests: count(),
      promptTokens: sql<string>`coalesce(sum((${aiUsage.promptTokens})::int), 0)`,
      completionTokens: sql<string>`coalesce(sum((${aiUsage.completionTokens})::int), 0)`,
    })
    .from(aiUsage)
    .where(
      and(eq(aiUsage.userId, userId), eq(aiUsage.modelId, modelId), windowFilter)
    );

  const requests = Number(row?.requests ?? 0);
  const promptTokens = Number(row?.promptTokens ?? 0);
  const completionTokens = Number(row?.completionTokens ?? 0);

  return {
    requests,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}
