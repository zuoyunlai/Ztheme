"use server";

import { db } from "@/db";
import { user as userTable, subscription } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUserId } from "@/lib/shared";
import { logError } from "@/lib/shared";
import { actionError, actionSuccess, ErrorCode, type ActionResult } from "@/types/errors";
import { polar } from "@/lib/polar";
import { deleteAvatarByUrl } from "@/lib/avatar-storage";

export async function deleteAccount(): Promise<ActionResult<boolean>> {
  try {
    const userId = await getCurrentUserId();

    // Try to delete Polar customer (cancels subscriptions + revokes benefits)
    // Free users won't have a Polar customer, so we catch and ignore errors
    try {
      await polar.customers.deleteExternal({ externalId: userId });
    } catch (_e) {
      // Expected for free users — no Polar customer exists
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
    await deleteAvatarByUrl(current?.image).catch((error) => {
      console.warn("[avatar] 删除账号时清理头像失败", error);
    });

    return actionSuccess(true);
  } catch (error) {
    logError(error as Error, { action: "deleteAccount" });
    return actionError(ErrorCode.UNKNOWN_ERROR, "Failed to delete account. Please try again.");
  }
}
