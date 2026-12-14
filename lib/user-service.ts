import { and, desc, eq, gt, ne } from "drizzle-orm";

import { db } from "@/db";
import {
  account as accountTable,
  paymentOrder,
  session as sessionTable,
  subscription,
  user as userTable,
} from "@/db/schema";

/** 用户的当前头像 URL；路由层不直接查库（见 P1-8 的分层门禁）。 */
export async function getUserImage(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ image: userTable.image })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return row?.image ?? null;
}

/** 登录方式判定只看 providerId 与是否存在密码哈希；哈希不外传。 */
export async function getUserLoginMethods(userId: string) {
  const accounts = await db
    .select({ providerId: accountTable.providerId, password: accountTable.password })
    .from(accountTable)
    .where(eq(accountTable.userId, userId));

  return {
    hasCredentialPassword: accounts.some(
      (row) => row.providerId === "credential" && !!row.password
    ),
    linkedProviders: accounts.map((row) => row.providerId),
  };
}

/** 本用户未过期会话；不下发 token（better-auth 的 /list-sessions 有 freshAge 限制）。 */
export async function getUserActiveSessions(userId: string) {
  return db
    .select({
      id: sessionTable.id,
      createdAt: sessionTable.createdAt,
      expiresAt: sessionTable.expiresAt,
      ipAddress: sessionTable.ipAddress,
      userAgent: sessionTable.userAgent,
    })
    .from(sessionTable)
    .where(and(eq(sessionTable.userId, userId), gt(sessionTable.expiresAt, new Date())))
    .orderBy(desc(sessionTable.createdAt));
}

/**
 * 删除账号的数据库部分（三步同事务）。
 * 支付订单保留用于对账，userId 置空；订阅与用户行删除。
 */
export async function deleteAccountData(userId: string): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(paymentOrder)
      .set({ userId: null, updatedAt: now })
      .where(eq(paymentOrder.userId, userId));

    await tx.delete(subscription).where(eq(subscription.userId, userId));
    await tx.delete(userTable).where(eq(userTable.id, userId));
  });
}

/** 撤销指定会话；返回是否真的删除了行（归属校验在 WHERE 内）。 */
export async function revokeSessionForUser(userId: string, sessionId: string): Promise<boolean> {
  const deleted = await db
    .delete(sessionTable)
    .where(and(eq(sessionTable.id, sessionId), eq(sessionTable.userId, userId)))
    .returning({ id: sessionTable.id });
  return deleted.length > 0;
}

/** 撤销除当前设备外的所有会话；返回被撤销条数。 */
export async function revokeOtherSessionsForUser(
  userId: string,
  currentSessionId: string
): Promise<number> {
  const deleted = await db
    .delete(sessionTable)
    .where(and(eq(sessionTable.userId, userId), ne(sessionTable.id, currentSessionId)))
    .returning({ id: sessionTable.id });
  return deleted.length;
}
