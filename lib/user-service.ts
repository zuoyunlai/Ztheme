import { and, desc, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { account as accountTable, session as sessionTable, user as userTable } from "@/db/schema";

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
