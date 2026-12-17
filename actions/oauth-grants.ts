"use server";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { oauthApp, oauthToken } from "@/db/schema";
import { getCurrentUserId, logError } from "@/lib/shared";
import { actionError, actionSuccess, ErrorCode, type ActionResult } from "@/types/errors";

/**
 * 用户侧的 OAuth 授权管理。
 *
 * 同意页承诺「你可以随时在账号设置中撤销授权」——这个文件就是那条路径。
 * 以前只有应用自撤销端点（要求 client_secret），用户无权收回授权，
 * 而 refresh token 有效期 30 天，应用可以持续读主题、消耗 AI 额度。
 */

export type OauthGrant = {
  appId: string;
  name: string;
  description: string | null;
  scopes: string[];
  lastGrantedAt: Date;
};

export async function getMyOauthGrants(): Promise<ActionResult<OauthGrant[]>> {
  try {
    const userId = await getCurrentUserId();
    const now = new Date();

    const rows = await db
      .select({
        appId: oauthToken.appId,
        name: oauthApp.name,
        description: oauthApp.description,
        scopes: oauthToken.scopes,
        createdAt: oauthToken.createdAt,
        accessTokenExpiresAt: oauthToken.accessTokenExpiresAt,
        refreshTokenExpiresAt: oauthToken.refreshTokenExpiresAt,
      })
      .from(oauthToken)
      .innerJoin(oauthApp, eq(oauthToken.appId, oauthApp.id))
      .where(and(eq(oauthToken.userId, userId), isNull(oauthToken.revokedAt)))
      .orderBy(desc(oauthToken.createdAt));

    const byApp = new Map<string, OauthGrant>();
    for (const row of rows) {
      // 只算仍然有效的授权：access 1 小时、refresh 30 天
      const active =
        (row.refreshTokenExpiresAt && row.refreshTokenExpiresAt > now) ||
        row.accessTokenExpiresAt > now;
      if (!active) continue;

      const existing = byApp.get(row.appId);
      if (!existing) {
        byApp.set(row.appId, {
          appId: row.appId,
          name: row.name,
          description: row.description,
          scopes: row.scopes,
          lastGrantedAt: row.createdAt,
        });
        continue;
      }
      // 同一应用的多次授权：scope 取并集，时间取最新
      existing.scopes = Array.from(new Set([...existing.scopes, ...row.scopes]));
      if (row.createdAt > existing.lastGrantedAt) existing.lastGrantedAt = row.createdAt;
    }

    return actionSuccess(Array.from(byApp.values()));
  } catch (error) {
    logError(error as Error, { action: "getMyOauthGrants" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "读取授权列表失败，请稍后再试。");
  }
}

/** 撤销某个应用在本账号下的全部令牌（按 userId + appId 收口）。 */
export async function revokeMyOauthGrant(appId: string): Promise<ActionResult<number>> {
  try {
    if (!appId || appId.length > 200) {
      return actionError(ErrorCode.VALIDATION_ERROR, "授权标识无效");
    }

    const userId = await getCurrentUserId();
    const now = new Date();
    const rows = await db
      .update(oauthToken)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(oauthToken.userId, userId),
          eq(oauthToken.appId, appId),
          isNull(oauthToken.revokedAt)
        )
      )
      .returning({ id: oauthToken.id });

    return actionSuccess(rows.length);
  } catch (error) {
    logError(error as Error, { action: "revokeMyOauthGrant", appId });
    return actionError(ErrorCode.UNKNOWN_ERROR, "撤销失败，请稍后再试。");
  }
}
