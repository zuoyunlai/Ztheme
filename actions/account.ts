"use server";

import { db } from "@/db";
import {
  account as accountTable,
  session as sessionTable,
  user as userTable,
  paymentOrder,
  subscription,
} from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import { getCurrentUserId } from "@/lib/shared";
import { logError } from "@/lib/shared";
import {
  actionError,
  actionSuccess,
  ErrorCode,
  UnauthorizedError,
  type ActionResult,
} from "@/types/errors";
import { deleteAvatarByUrl } from "@/lib/avatar-storage";
import { auth } from "@/lib/auth";
import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { CACHE_TAGS } from "@/utils/cache-tags";

/**
 * 当前账号是否设置了邮箱密码。
 * 纯 OAuth 账号没有 credential 记录，改密对话框点了必然失败，入口应当隐藏。
 */
export async function getHasCredentialPassword(): Promise<boolean> {
  try {
    const userId = await getCurrentUserId();
    const rows = await db
      .select({ password: accountTable.password })
      .from(accountTable)
      .where(
        and(
          eq(accountTable.userId, userId),
          eq(accountTable.providerId, "credential")
        )
      )
      .limit(1);
    return rows.some((row) => !!row.password);
  } catch (error) {
    logError(error as Error, { action: "getHasCredentialPassword" });
    return false;
  }
}

/** 删号要求会话足够新：这是不可逆操作，防止被盗会话一键删号。 */
const DELETE_ACCOUNT_FRESH_WINDOW_MS = 15 * 60 * 1000;

export async function deleteAccount(): Promise<ActionResult<boolean>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id || !session.session?.id) throw new UnauthorizedError();

    const sessionAge = Date.now() - new Date(session.session.createdAt).getTime();
    if (!Number.isFinite(sessionAge) || sessionAge > DELETE_ACCOUNT_FRESH_WINDOW_MS) {
      return actionError(
        ErrorCode.VALIDATION_ERROR,
        "为了保证安全，请退出并重新登录后再删除账号"
      );
    }

    const userId = session.user.id;

    // 删用户前取出头像 URL：删完就查不到了，本地文件会变孤儿
    const [current] = await db
      .select({ image: userTable.image })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    const now = new Date();

    // 三步必须同事务：否则中途失败会留下「订单清了、账号还在」的半删态。
    await db.transaction(async (tx) => {
      // 支付订单**保留**：金额、交易号与状态是对账和退款的依据。
      // userId 置空（onDelete: set null），回调仍能认领并提示人工退款。
      await tx
        .update(paymentOrder)
        .set({ userId: null, updatedAt: now })
        .where(eq(paymentOrder.userId, userId));

      // 订阅随账号回收（订阅本身没有对外价值，保留会继续放权）
      await tx.delete(subscription).where(eq(subscription.userId, userId));

      // Delete user — CASCADE handles: sessions, accounts, themes,
      // communityThemes, communityThemeTags, themeLikes, aiUsage, aiFeatureQuota,
      // themeAccessToken, oauthAuthorizationCode, oauthToken
      await tx.delete(userTable).where(eq(userTable.id, userId));
    });

    // 本地头像文件不在库里，需要单独清；第三方 URL 不碰
    await deleteAvatarByUrl(current?.image, userId).catch((error) => {
      console.warn("[avatar] 删除账号时清理头像失败", error);
    });

    // 删号会 CASCADE 掉该用户的公开主题，社区列表与徽章缓存必须立即失效。
    revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });

    return actionSuccess(true);
  } catch (error) {
    logError(error as Error, { action: "deleteAccount" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "Failed to delete account. Please try again.");
  }
}

/**
 * 撤销（退出）指定设备的登录会话。
 *
 * 为什么不用 better-auth 的 /list-sessions + /revoke-session：
 *   1. `/list-sessions` 挂 freshSessionMiddleware，会话创建超过 freshAge（默认 24h）
 *      就返回 403 SESSION_NOT_FRESH——账号页正常打开、设备列表却永远加载失败。
 *      而 `/revoke-session` 用的是 sensitiveSessionMiddleware（不查 freshAge），
 *      于是出现「能撤销但看不见」的荒谬组合。
 *   2. better-auth 的列表把每个会话的 token 一起下发给浏览器；按 id 撤销后
 *      这个 bearer 凭据没有理由再进客户端。
 *
 * 归属校验在 WHERE 里做：别人的 sessionId 传进来也删不掉任何行。
 */
export async function revokeSessionById(sessionId: string): Promise<ActionResult<boolean>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id || !session.session?.id) throw new UnauthorizedError();

    // 当前设备不允许从列表里踢出：这一步会让本页立刻失效，且用户本意通常是「别的设备」
    if (session.session.id === sessionId) {
      return actionError(ErrorCode.VALIDATION_ERROR, "当前设备请用「退出登录」");
    }

    const deleted = await db
      .delete(sessionTable)
      .where(and(eq(sessionTable.id, sessionId), eq(sessionTable.userId, session.user.id)))
      .returning({ id: sessionTable.id });

    if (deleted.length === 0) {
      return actionError(ErrorCode.UNKNOWN_ERROR, "该设备已不存在");
    }

    return actionSuccess(true);
  } catch (error) {
    logError(error as Error, { action: "revokeSessionById" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "退出该设备失败，请重试");
  }
}

/** 撤销除当前设备外的所有会话；返回被撤销的条数。 */
export async function revokeMyOtherSessions(): Promise<ActionResult<number>> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id || !session.session?.id) throw new UnauthorizedError();

    const deleted = await db
      .delete(sessionTable)
      .where(
        and(
          eq(sessionTable.userId, session.user.id),
          ne(sessionTable.id, session.session.id)
        )
      )
      .returning({ id: sessionTable.id });

    return actionSuccess(deleted.length);
  } catch (error) {
    logError(error as Error, { action: "revokeMyOtherSessions" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "退出其它设备失败，请重试");
  }
}
