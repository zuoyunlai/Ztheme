import cuid from "cuid";
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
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

  const id = cuid();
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
  const id = cuid();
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
  // target 锁定「这一行属于该用户、且尚未退还」
  const target = db.$with("refund_target").as(
    db
      .select({ id: aiUsage.id })
      .from(aiUsage)
      .where(and(eq(aiUsage.id, usageId), eq(aiUsage.userId, userId), ne(aiUsage.tier, "refunded")))
  );

  // 主查询把这一行标成 refunded。整条语句是原子的：不会出现
  // 「行已标记、额度没退」的半状态。幂等靠 target 里的
  // tier <> 'refunded' 保证——第二次退额不会再次命中。
  const marked = await db
    .with(target)
    .update(aiUsage)
    .set({ tier: "refunded" })
    .where(inArray(aiUsage.id, db.select({ id: target.id }).from(target)))
    .returning({ id: aiUsage.id, feature: aiUsage.feature });

  // 按功能分档之后，退款还要把 ai_feature_quota 里对应功能的计数减回去，
  // 否则「失败一次」会永久吃掉这个功能的一次免费机会。
  // 订阅期用量的 feature 为 null，本来就没占过额度，不该减。
  const feature = marked[0]?.feature;
  if (marked.length > 0 && feature) {
    await db
      .update(aiFeatureQuota)
      .set({
        used: sql`GREATEST(0, ${aiFeatureQuota.used} - 1)`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(aiFeatureQuota.userId, userId), eq(aiFeatureQuota.feature, feature))
      );
  }

  return marked.length > 0;
}

export async function getAllTimeRequestCount(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(aiUsage)
    // refunded 是失败的调用，不该计入用户的请求总数
    .where(and(eq(aiUsage.userId, userId), ne(aiUsage.tier, "refunded")));

  return result[0]?.count ?? 0;
}
