"use server";

import { db } from "@/db";
import { account as accountTable, user as userTable, subscription } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getCurrentUserId } from "@/lib/shared";
import { logError } from "@/lib/shared";
import { actionError, actionSuccess, ErrorCode, type ActionResult } from "@/types/errors";
import { isPolarConfigured, isPolarNotFound, polar } from "@/lib/polar";
import { deleteAvatarByUrl } from "@/lib/avatar-storage";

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

export async function deleteAccount(): Promise<ActionResult<boolean>> {
  try {
    const userId = await getCurrentUserId();

    // 只有配置了 Polar 才尝试取消远端订阅。免费用户 / 自托管无 Polar 时跳过。
    if (isPolarConfigured()) {
      try {
        await polar.customers.deleteExternal({ externalId: userId });
      } catch (error) {
        if (!isPolarNotFound(error)) {
          logError(error as Error, { action: "deleteAccount.polar" });
          return actionError(
            ErrorCode.UNKNOWN_ERROR,
            "无法取消订阅，账号未删除，请稍后重试"
          );
        }
      }
    }

    // Delete subscription records (no CASCADE on this table)
    await db.delete(subscription).where(eq(subscription.userId, userId));

    // 删用户前取出头像 URL：删完就查不到了，本地文件会变孤儿
    const [current] = await db
      .select({ image: userTable.image })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    // Delete user — CASCADE handles: sessions, accounts, themes,
    // communityThemes, communityThemeTags, themeLikes, aiUsage,
    // oauthAuthorizationCode, oauthToken
    await db.delete(userTable).where(eq(userTable.id, userId));

    // 本地头像文件不在库里，需要单独清；第三方 URL 不碰
    await deleteAvatarByUrl(current?.image, userId).catch((error) => {
      console.warn("[avatar] 删除账号时清理头像失败", error);
    });

    return actionSuccess(true);
  } catch (error) {
    logError(error as Error, { action: "deleteAccount" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "Failed to delete account. Please try again.");
  }
}
