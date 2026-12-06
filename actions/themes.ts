"use server";

import { db } from "@/db";
import { theme as themeTable, communityTheme } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import cuid from "cuid";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { revalidateTag } from "next/cache";
import { CACHE_TAGS } from "@/utils/cache-tags";
import { type ThemeStyles } from "@/types/theme";
import { cache } from "react";
import {
  UnauthorizedError,
  ValidationError,
  ThemeNotFoundError,
  ErrorCode,
  actionError,
  actionSuccess,
  type ActionResult,
} from "@/types/errors";
import { logError } from "@/lib/shared";
import {
  createThemeForUser,
  lockUserAndCheckThemeQuota,
  updateThemeForUser,
} from "@/lib/theme-service";
import { recordThemeVersion } from "@/lib/theme-version-service";
import { describeVerification, type VerificationSummary } from "@/utils/verification-summary";
import { verifyTheme } from "@/utils/theme-verified";
import { assertThemeValuesSafe } from "@/utils/theme-value-guard";

// Helper to get user ID with better error handling
async function getCurrentUserId(): Promise<string> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }

  return session.user.id;
}

/**
 * 主题数量上限与创建/更新实现都在 lib/theme-service（只能在服务端 import）。
 * 这里只负责把会话身份传给服务层，身份不能从客户端参数取。
 */

// Layer 1: Clean server actions with proper error handling
export async function getThemes() {
  try {
    const userId = await getCurrentUserId();
    const userThemes = await db
      .select({
        id: themeTable.id,
        userId: themeTable.userId,
        name: themeTable.name,
        styles: themeTable.styles,
        createdAt: themeTable.createdAt,
        updatedAt: themeTable.updatedAt,
        isPublished: sql<boolean>`${communityTheme.id} is not null`.as(
          "is_published"
        ),
      })
      .from(themeTable)
      .leftJoin(communityTheme, eq(themeTable.id, communityTheme.themeId))
      .where(eq(themeTable.userId, userId));
    return userThemes;
  } catch (error) {
    // 编辑器预设加载可能在会话过期后触发；空列表比 500 噪声更合适
    if (error instanceof UnauthorizedError) return [];
    logError(error as Error, { action: "getThemes" });
    throw error;
  }
}

export const getTheme = cache(async (themeId: string) => {
  try {
    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    // 与 /themes/[id] 共用同一套可见性：已发布公开，未发布仅本人。
    // 编辑器路由与客户端 action 都走这里，只按 id 查等于把他人草稿读出来。
    return await getViewableTheme(themeId);
  } catch (error) {
    logError(error as Error, { action: "getTheme", themeId });
    throw error;
  }
});

/**
 * 公开可读的主题：**只有已发布到社区的主题**才允许匿名读取。
 *
 * 为什么不直接按 id 查：/r/themes/[id]、/r/v0/[id]、/themes/[id] 这些公开面
 * 只允许「已发布」这一条件；编辑器与客户端读取走 getTheme/getViewableTheme，
 * 额外允许本人读取自己的草稿。
 */
export const getPublicTheme = cache(async (themeId: string) => {
  if (!themeId) {
    throw new ValidationError("Theme ID required");
  }

  const [published] = await db
    .select({ theme: themeTable })
    .from(themeTable)
    .innerJoin(communityTheme, eq(communityTheme.themeId, themeTable.id))
    .where(eq(themeTable.id, themeId))
    .limit(1);

  if (!published) {
    throw new ThemeNotFoundError();
  }

  return published.theme;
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

  const [owned] = await db
    .select()
    .from(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
    .limit(1);

  if (!owned) {
    throw new ThemeNotFoundError();
  }

  return owned;
}

/**
 * 「提交验证」：按当前用户与主题 id 现算三项判定（对比度 / 规则 / CJK）。
 *
 * 只查 themeTable 且带 userId 条件：已发布主题的公开读取走 getViewableTheme，
 * 这里不该成为按 id 探测他人私有主题的入口。
 *
 * 验证是纯函数判定，不写库：徽章永远跟当前 styles 一致，保存主题后自然重算，
 * 不存在「曾经通过」这种会过期的状态。
 */
export async function verifyMyTheme(themeId: string): Promise<ActionResult<VerificationSummary>> {
  try {
    if (!themeId) return actionError(ErrorCode.VALIDATION_ERROR, "Theme ID required");

    const userId = await getCurrentUserId();
    const [owned] = await db
      .select({
        id: themeTable.id,
        name: themeTable.name,
        styles: themeTable.styles,
      })
      .from(themeTable)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .limit(1);

    if (!owned) return actionError(ErrorCode.THEME_NOT_FOUND, "Theme not found");

    return actionSuccess(
      describeVerification(verifyTheme(owned.id, owned.name ?? owned.id, owned.styles as never))
    );
  } catch (error) {
    logError(error as Error, { action: "verifyMyTheme", themeId });
    if ((error as Error)?.name === "UnauthorizedError") {
      return actionError(ErrorCode.UNAUTHORIZED, "Unauthorized");
    }
    return actionError(ErrorCode.UNKNOWN_ERROR, "验证失败，请稍后重试");
  }
}

/**
 * 页面/编辑器路径的创建入口：身份只来自会话。
 * OAuth 的 Bearer 路径走 lib/theme-service 的 createThemeForUser，不经过本 action。
 */
export async function createTheme(formData: { name: string; styles: ThemeStyles }) {
  try {
    const userId = await getCurrentUserId();
    return await createThemeForUser(userId, formData);
  } catch (error) {
    logError(error as Error, { action: "createTheme", formData: { name: formData.name } });
    throw error;
  }
}

/**
 * 复制一个可见主题为当前用户自己的副本。
 *
 * 可见性沿用 getViewableTheme：公开主题任何人可复制；他人未发布主题按「不存在」处理，
 * 避免这个入口变成草稿存在性探测器。副本默认私有，并写入 v1 快照，
 * 之后与普通主题一样走版本历史与发布流程。
 */
export async function forkTheme(themeId: string) {
  try {
    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    const userId = await getCurrentUserId();

    let source: Awaited<ReturnType<typeof getViewableTheme>>;
    try {
      source = await getViewableTheme(themeId);
    } catch (error) {
      if (error instanceof ThemeNotFoundError) {
        return actionError(ErrorCode.THEME_NOT_FOUND, "主题不存在或不可见");
      }
      throw error;
    }

    // 来源可能是写入门槛上线前落库的公开主题：复制时也不能把注入值带进新主题
    try {
      assertThemeValuesSafe(source.styles as ThemeStyles);
    } catch (error) {
      if (error instanceof ValidationError) {
        return actionError(ErrorCode.VALIDATION_ERROR, "主题包含不安全的令牌值，无法复制");
      }
      throw error;
    }

    const now = new Date();
    // 保留「副本」后缀不被截断：名称上限 50，后缀占 3 个字符
    const name = `${source.name.slice(0, 47)} 副本`;

    const result = await db.transaction(
      async (
        tx
      ): Promise<
        | { quotaError: ActionResult<never> }
        | { inserted: typeof themeTable.$inferSelect }
      > => {
        const quotaError = await lockUserAndCheckThemeQuota(tx, userId);
        if (quotaError) return { quotaError };

        const [inserted] = await tx
          .insert(themeTable)
          .values({
            id: cuid(),
            userId,
            name,
            styles: source.styles,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        return { inserted };
      }
    );

    if ("quotaError" in result) return result.quotaError;

    await recordThemeVersion(
      result.inserted.id,
      result.inserted.name,
      result.inserted.styles
    );

    return actionSuccess(result.inserted);
  } catch (error) {
    logError(error as Error, { action: "forkTheme", themeId });
    throw error;
  }
}

export async function updateTheme(formData: {
  id: string;
  name?: string;
  styles?: ThemeStyles;
}) {
  try {
    const userId = await getCurrentUserId();
    const result = await updateThemeForUser(userId, formData);
    // 已发布主题的公开读取（/r/themes/*、徽章）都挂在 community-themes 标签上：
    // 改色后不失效，详情页与 SVG 徽章会长达一小时给出不同结论。失败会抛错，走不到这里。
    revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });
    return result;
  } catch (error) {
    logError(error as Error, { action: "updateTheme", themeId: formData.id });
    throw error;
  }
}

export async function deleteTheme(themeId: string) {
  try {
    const userId = await getCurrentUserId();

    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    const [deletedTheme] = await db
      .delete(themeTable)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .returning({ id: themeTable.id, name: themeTable.name });

    if (!deletedTheme) {
      throw new ThemeNotFoundError("Theme not found or not owned by user");
    }

    // 公开列表与徽章都挂在 community-themes 标签上；删除后必须立即失效，
    // 否则已下架主题还能在缓存窗口内被看到。
    revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });
    return deletedTheme;
  } catch (error) {
    logError(error as Error, { action: "deleteTheme", themeId });
    throw error;
  }
}
