import { cache } from "react";

import { getOwnedTheme, getPublishedTheme } from "@/lib/theme-service";
import { getCurrentUserId } from "@/lib/shared";
import { ThemeNotFoundError, ValidationError } from "@/types/errors";

/**
 * 主题可见性：公开可读 / 本人可读。
 *
 * 这层只管「能不能读」，数据查询在 lib/theme-service，身份来自会话。
 * 放在 lib 而不是 actions，是因为 lib/route-theme、lib/theme-detail 与
 * 路由层都要用它——从 lib 反向 import actions 是分层倒置。
 *
 * 两条口径：
 * - getPublicTheme：**只有已发布到社区的主题**才允许匿名读取；
 * - getViewableTheme：已发布主题，或当前用户自己的未发布主题。
 */

/**
 * 公开可读的主题：不存在就按 ThemeNotFoundError 处理。
 *
 * 为什么不直接按 id 查：/r/themes/[id]、/r/v0/[id]、/themes/[id] 这些公开面
 * 只允许「已发布」这一条件；编辑器与客户端读取走 getViewableTheme，
 * 额外允许本人读取自己的草稿。
 */
export const getPublicTheme = cache(async (themeId: string) => {
  if (!themeId) {
    throw new ValidationError("Theme ID required");
  }

  const published = await getPublishedTheme(themeId);
  if (!published) {
    throw new ThemeNotFoundError();
  }

  return published;
});

/**
 * 页面/编辑器用：已发布主题，或本人未发布的主题。
 *
 * 未发布且不属于当前用户时按「不存在」处理（抛 ThemeNotFoundError），刻意不用 403——
 * 否则这个端点就成了存在性探测器，可以用它枚举别人的草稿 id。
 */
export async function getViewableTheme(themeId: string) {
  try {
    return await getPublicTheme(themeId);
  } catch (error) {
    if (!(error instanceof ThemeNotFoundError)) {
      throw error;
    }
  }

  let userId: string;
  try {
    userId = await getCurrentUserId();
  } catch {
    throw new ThemeNotFoundError();
  }

  const owned = await getOwnedTheme(userId, themeId);
  if (!owned) {
    throw new ThemeNotFoundError();
  }

  return owned;
}
