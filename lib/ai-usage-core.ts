import cuid from "cuid";
import { and, count, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { aiFeatureQuota, aiUsage, user } from "@/db/schema";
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
 * 占用的是哪一档的额度。
 *
 * - `free`：计入 user.ai_requests_used（免费额度计数器），受 quota 限制
 * - `pro` ：只写用量流水，**不**计入免费额度计数器，也不受 quota 限制
 *
 * 分档是必须的：免费额度计数器若把 Pro 期间的用量也累加，
 * 用户订阅一段时间再降级，就会因为「已用次数」早已超过上限而被永久锁死。
 */
export type UsageTier = "free" | "pro";

/**
 * 用量行在表里可能出现的第三种档位。
 *
 * `refunded` = 这次调用占过额度但**没有成功**，额度已原样退回。
 * 保留这一行而不是删掉：它证明「确实发起过一次调用」，
 * 将来排查「用户说他扣了额度」时能对上账。
 */
export type UsageRowTier = UsageTier | "refunded";

interface ConsumeAIUsageInput {
  userId: string;
  modelId: string;
  quota?: number;
  promptTokens?: number;
  completionTokens?: number;
  tier?: UsageTier;
  /** 这条用量属于哪个 AI 功能；旧调用路径可以不传。 */
  feature?: string | null;
}

/**
 * 单条 SQL 完成「占用额度 + 记录用量」。
 *
 * user.aiRequestsUsed 的 UPDATE 行锁会串行化同一用户的并发占用；仅给 ai_usage
 * 加 count 子查询不够——并发语句可能读到同一快照，仍然超额。CTE 让计数与
 * 用量行同事务提交，Neon HTTP 也不需要多语句事务。
 */
async function consumeAIUsage({
  userId,
  modelId,
  quota,
  promptTokens = 0,
  completionTokens = 0,
  tier = "free",
  feature = null,
}: ConsumeAIUsageInput) {
  const id = cuid();
  const createdAt = new Date();
  const daysSinceEpoch = getDaysSinceEpoch(0).toString();

  const quotaUpdate = db.$with("quota_update").as(
    db
      .update(user)
      .set(
        // 只有 free 档动免费额度计数器；pro 档只碰一下用户行（保持行锁语义）。
        tier === "free"
          ? { aiRequestsUsed: sql`${user.aiRequestsUsed} + 1` }
          : { updatedAt: createdAt }
      )
      .where(
        and(
          eq(user.id, userId),
          tier === "free" && quota !== undefined ? lt(user.aiRequestsUsed, quota) : undefined
        )
      )
      .returning({ id: user.id })
  );

  const [insertedUsage] = await db
    .with(quotaUpdate)
    .insert(aiUsage)
    .select(
      sql`select ${id}, ${userId}, ${modelId}, ${promptTokens.toString()}, ${completionTokens.toString()}, ${daysSinceEpoch}, ${createdAt.toISOString()}, ${tier}, ${feature} from ${quotaUpdate}`
    )
    .returning();

  return insertedUsage ?? null;
}

export async function recordAIUsageForUser(
  userId: string,
  input: { modelId: string; promptTokens?: number; completionTokens?: number }
) {
  const validation = recordUsageSchema.safeParse(input);
  if (!validation.success) {
    throw new ValidationError("Invalid usage data", validation.error.format());
  }

  // 订阅期用量：只记流水，不占免费额度。
  const insertedUsage = await consumeAIUsage({ userId, ...validation.data, tier: "pro" });
  if (!insertedUsage) {
    throw new Error("AI 用量写入失败：当前用户不存在");
  }
  return insertedUsage;
}

/** 免费用户原子占用一次额度；返回 null 表示已达上限，未写入任何用量。 */
export async function tryConsumeFreeQuota(input: {
  userId: string;
  quota: number;
  modelId: string;
}) {
  return consumeAIUsage({ ...input, tier: "free" });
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

  const [quotaRow] = await db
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
  const [insertedUsage] = await db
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
}

/**
 * 退还一次失败的 AI 调用所占用的额度。
 *
 * 存在的理由：额度是**先占后调**的（见 consumeAIUsage 的注释），
 * 这样客户端中途断开也照样计费、防止刷流。但「先占后调」覆盖不了
 * **服务端失败**——provider 超时、5xx、schema 校验不通过，
 * 用户既没拿到结果、又被扣掉一次免费额度。免费额度只有几次，
 * 这种白扣会直接劝退付费转化。
 *
 * 语义：
 * - 只有 `free` 档才占过免费额度，因此只有它会回退计数器；
 * - `pro` 档本来就没占计数器，只把行标成 refunded 以便统计排除；
 * - 幂等：行已是 refunded 时不再命中，计数器不会被减第二次；
 * - 计数器的下限是 0，重复退额不会把它减成负数。
 */
export async function refundAiUsage(userId: string, usageId: string): Promise<boolean> {
  // target 锁定「这一行属于该用户、且尚未退还」，并把**原档位**留在里面：
  // UPDATE ... RETURNING 返回的是更新后的值，拿不到原 tier。
  const target = db.$with("refund_target").as(
    db
      .select({ id: aiUsage.id, tier: aiUsage.tier })
      .from(aiUsage)
      .where(and(eq(aiUsage.id, usageId), eq(aiUsage.userId, userId), ne(aiUsage.tier, "refunded")))
  );

  // counter 是 data-modifying CTE：Postgres 保证它**恰好执行一次**，
  // 与主查询是否读到它的输出无关。它只对原档位是 free 的行生效——
  // pro 档本来就没占过免费额度，不该被减。
  const counter = db.$with("refund_counter").as(
    db
      .update(user)
      .set({ aiRequestsUsed: sql`GREATEST(0, ${user.aiRequestsUsed} - 1)` })
      .where(
        and(
          eq(user.id, userId),
          sql`EXISTS (SELECT 1 FROM ${target} WHERE ${target.tier} = 'free')`
        )
      )
      .returning({ id: user.id })
  );

  // 主查询把这一行标成 refunded。整条语句是原子的：不会出现
  // 「行已标记、计数器没退」的半状态。幂等靠 target 里的
  // tier <> 'refunded' 保证——第二次退额不会再次命中，计数器不会被减第二次。
  const marked = await db
    .with(target, counter)
    .update(aiUsage)
    .set({ tier: "refunded" })
    .where(inArray(aiUsage.id, db.select({ id: target.id }).from(target)))
    .returning({ id: aiUsage.id, feature: aiUsage.feature });

  // 按功能分档之后，退款还要把 ai_feature_quota 里对应功能的计数减回去，
  // 否则「失败一次」会永久吃掉这个功能的一次免费机会。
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

/**
 * 只统计免费档的用量行数。
 *
 * 与 getAllTimeRequestCount 的差别就是 Pro 期用量——降级后要重算剩余额度时用它。
 */
export async function getFreeTierRequestCount(userId: string): Promise<number> {
  const result = await db
    .select({ count: count() })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), eq(aiUsage.tier, "free")));

  return result[0]?.count ?? 0;
}
