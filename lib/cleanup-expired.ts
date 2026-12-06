import { and, isNotNull, isNull, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { aiUsage, oauthAuthorizationCode, oauthToken, themeAccessToken } from "@/db/schema";

/**
 * 过期数据清理。
 *
 * R-08：授权码、访问/刷新令牌、用量流水、已吊销的 PAT —— 这些表原本只增不删，
 * `expiresAt` 既没有索引也没有清理路径，表体积与备份成本随时间单调增长。
 *
 * 清理规则（都按「已经没有任何用途」为准，不碰仍然有效的行）：
 * - 授权码：过期即删
 * - 令牌：访问令牌过期，且刷新令牌也已过期或本来就没有 → 删
 * - 用量流水：只保留近 N 天（默认 90 天），更早的没有对账价值
 * - PAT：吊销超过 7 天即删（吊销后短期还要能查「我吊销过哪一条」）
 *
 * 每条删除都带条件，不会误删仍然有效的行；索引由 db/schema.ts 提供。
 */

/** 用量流水保留天数。 */
export const AI_USAGE_RETENTION_DAYS = 90;

/** 吊销后的 PAT 保留天数。 */
export const REVOKED_TOKEN_RETENTION_DAYS = 7;

export interface CleanupResult {
  authorizationCodes: number;
  oauthTokens: number;
  aiUsage: number;
  revokedTokens: number;
}

export async function cleanupExpiredData(
  options: { now?: Date; aiUsageRetentionDays?: number } = {}
): Promise<CleanupResult> {
  const now = options.now ?? new Date();
  const retentionDays = options.aiUsageRetentionDays ?? AI_USAGE_RETENTION_DAYS;

  // 1. 过期的授权码
  const codes = await db
    .delete(oauthAuthorizationCode)
    .where(lt(oauthAuthorizationCode.expiresAt, now))
    .returning({ id: oauthAuthorizationCode.id });

  // 2. 令牌：访问令牌过期，且刷新令牌也不再生效
  const tokens = await db
    .delete(oauthToken)
    .where(
      and(
        lt(oauthToken.accessTokenExpiresAt, now),
        or(
          isNotNull(oauthToken.revokedAt),
          // 没有刷新令牌有效期的行：访问令牌过期即可删除。
          // 不能用 `column === null`，那是拿列对象和 null 比较，永远为 false。
          isNull(oauthToken.refreshTokenExpiresAt),
          lt(oauthToken.refreshTokenExpiresAt, now)
        )
      )
    )
    .returning({ id: oauthToken.id });

  // 3. 用量流水：只保留近 N 天
  const usageCutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  const usages = await db
    .delete(aiUsage)
    .where(lt(aiUsage.createdAt, usageCutoff))
    .returning({ id: aiUsage.id });

  // 4. 已吊销超过 7 天的 PAT
  const revokedCutoff = new Date(
    now.getTime() - REVOKED_TOKEN_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );
  const revoked = await db
    .delete(themeAccessToken)
    .where(
      and(isNotNull(themeAccessToken.revokedAt), lt(themeAccessToken.revokedAt, revokedCutoff))
    )
    .returning({ id: themeAccessToken.id });

  return {
    authorizationCodes: codes.length,
    oauthTokens: tokens.length,
    aiUsage: usages.length,
    revokedTokens: revoked.length,
  };
}

/**
 * 启动时跑一次清理。
 *
 * 不阻塞启动：失败只记日志，不让应用起不来。
 */
export async function runStartupCleanup(): Promise<void> {
  try {
    const result = await cleanupExpiredData();
    const total =
      result.authorizationCodes + result.oauthTokens + result.aiUsage + result.revokedTokens;
    if (total > 0) {
      console.log(
        `[cleanup] 已清理：授权码 ${result.authorizationCodes}、令牌 ${result.oauthTokens}、` +
          `用量 ${result.aiUsage}、已吊销令牌 ${result.revokedTokens}`
      );
    }
  } catch (error) {
    console.warn("[cleanup] 启动清理失败（不影响启动）：", error);
  }
}
