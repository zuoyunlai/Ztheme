import { and, count, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { themeAccessToken, user } from "@/db/schema";
import {
  DEFAULT_DB_TOKEN_SCOPE,
  generateDbToken,
  hashToken,
} from "@/lib/theme-access-token";

/**
 * 入库式长期令牌（PAT）：可逐个吊销。
 *
 * 只存 SHA-256 指纹——数据库泄露也拿不到可用令牌。
 * 明文只在创建那一刻返回，之后任何接口都只回列表元数据。
 */
/** 每个用户同时有效的入库令牌上限：签发接口不能变成无限写入入口 */
export const MAX_DB_TOKENS_PER_USER = 20;

/** 长期令牌默认有效期：90 天。 */
export const DB_TOKEN_TTL_DAYS = 90;

/** 有效令牌数量已达上限（并发安全的判定在事务内完成）。 */
export class DbTokenLimitError extends Error {
  constructor() {
    super(`最多保留 ${MAX_DB_TOKENS_PER_USER} 个有效长期令牌，请先吊销不用的`);
    this.name = "DbTokenLimitError";
  }
}

export async function createDbToken(
  userId: string,
  label?: string,
  scope: string = DEFAULT_DB_TOKEN_SCOPE,
  options: { ttlDays?: number } = {}
) {
  const { token, hash } = generateDbToken();
  const createdAt = new Date();
  const ttlDays = Math.max(1, options.ttlDays ?? DB_TOKEN_TTL_DAYS);
  const expiresAt = new Date(createdAt.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    // 锁用户行，让同一用户的并发签发串行化：先计数、后插入必须是一个原子操作。
    await tx.execute(sql`select id from ${user} where id = ${userId} for update`);
    const [row] = await tx
      .select({ value: count() })
      .from(themeAccessToken)
      .where(and(eq(themeAccessToken.userId, userId), isNull(themeAccessToken.revokedAt)));
    if (Number(row?.value ?? 0) >= MAX_DB_TOKENS_PER_USER) {
      throw new DbTokenLimitError();
    }

    await tx.insert(themeAccessToken).values({
      id: `tok_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      userId,
      tokenHash: hash,
      label: label?.trim().slice(0, 60) || null,
      scope,
      createdAt,
      expiresAt,
    });
  });

  return { token, expiresAt };
}

export async function listDbTokens(userId: string) {
  return db
    .select({
      id: themeAccessToken.id,
      label: themeAccessToken.label,
      scope: themeAccessToken.scope,
      createdAt: themeAccessToken.createdAt,
      lastUsedAt: themeAccessToken.lastUsedAt,
      expiresAt: themeAccessToken.expiresAt,
      revokedAt: themeAccessToken.revokedAt,
    })
    .from(themeAccessToken)
    .where(eq(themeAccessToken.userId, userId))
    .orderBy(desc(themeAccessToken.createdAt));
}

export async function revokeDbToken(userId: string, id: string) {
  const rows = await db
    .update(themeAccessToken)
    .set({ revokedAt: new Date() })
    .where(and(eq(themeAccessToken.id, id), eq(themeAccessToken.userId, userId), isNull(themeAccessToken.revokedAt)))
    .returning({ id: themeAccessToken.id });

  return rows.length > 0;
}

/** 校验明文令牌；命中就顺手更新 lastUsedAt（失败不影响鉴权结果）。 */
export async function verifyDbToken(
  token: string
): Promise<{ userId: string; scope: string } | null> {
  if (!token.startsWith("zpat_")) return null;

  const [row] = await db
    .select({
      id: themeAccessToken.id,
      userId: themeAccessToken.userId,
      scope: themeAccessToken.scope,
      expiresAt: themeAccessToken.expiresAt,
    })
    .from(themeAccessToken)
    .where(and(eq(themeAccessToken.tokenHash, hashToken(token)), isNull(themeAccessToken.revokedAt)))
    .limit(1);

  if (!row) return null;
  // 过期即失效（历史行在迁移里已回填 expiresAt）
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;

  void db
    .update(themeAccessToken)
    .set({ lastUsedAt: new Date() })
    .where(eq(themeAccessToken.id, row.id))
    .catch(() => undefined);

  return { userId: row.userId, scope: row.scope as string };
}
