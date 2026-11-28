"use server";

import { z } from "zod";
import { db } from "@/db";
import { theme as themeTable, communityTheme } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import cuid from "cuid";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { themeStylesSchema, type ThemeStyles } from "@/types/theme";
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
import { MAX_FREE_THEMES } from "@/lib/constants";
import { getMyActiveSubscription } from "@/lib/subscription";
import { logError } from "@/lib/shared";
import { recordThemeVersion } from "@/actions/theme-versions";
import { mergeThemeStylesWithDefaults } from "@/utils/theme-styles";
import { describeVerification, type VerificationSummary } from "@/utils/verification-summary";
import { verifyTheme } from "@/utils/theme-verified";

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
 * 主题数量上限：免费用户 MAX_FREE_THEMES 个，订阅用户不限。
 * createTheme 与 forkTheme 共用，避免两条创建路径口径漂移。
 */
async function checkThemeQuota(userId: string) {
  const userThemes = await db
    .select({ id: themeTable.id })
    .from(themeTable)
    .where(eq(themeTable.userId, userId));

  if (userThemes.length < MAX_FREE_THEMES) return null;

  const activeSubscription = await getMyActiveSubscription(userId);
  const isSubscribed =
    !!activeSubscription &&
    activeSubscription?.productId === process.env.NEXT_PUBLIC_TWEAKCN_PRO_PRODUCT_ID;

  if (isSubscribed) return null;

  return actionError(
    ErrorCode.THEME_LIMIT_REACHED,
    `You have reached the limit of ${MAX_FREE_THEMES} themes.`
  );
}

const createThemeSchema = z.object({
  name: z.string().min(1, "Theme name cannot be empty").max(50, "Theme name too long"),
  styles: themeStylesSchema,
});

const updateThemeSchema = z.object({
  id: z.string().min(1, "Theme ID required"),
  name: z.string().min(1, "Theme name cannot be empty").max(50, "Theme name too long").optional(),
  styles: themeStylesSchema.optional(),
});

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
 * `actingUserId` 用于 OAuth 授权场景：那条请求带的是 Bearer token、没有浏览器会话，
 * 调用方（app/api/v1/themes）已按 scope + token 校验过身份后把 userId 传进来。
 * 页面/编辑器路径不传，仍走会话。归属校验与配额都还在本函数里，不另写一套。
 */
export async function createTheme(
  formData: { name: string; styles: ThemeStyles },
  options?: { actingUserId?: string }
) {
  try {
    const userId = options?.actingUserId ?? (await getCurrentUserId());

    // 上游预设（如 twitter）缺个别排版键：先补默认值再校验，否则保存直接报「无效输入」
    const normalizedStyles = mergeThemeStylesWithDefaults({
      light: formData.styles?.light,
      dark: formData.styles?.dark,
      brands: formData.styles?.brands,
    });
    const validation = createThemeSchema.safeParse({
      name: formData.name,
      styles: normalizedStyles,
    });
    if (!validation.success) {
      throw new ValidationError("Invalid input", validation.error.format());
    }

    // Check theme limit
    const quotaError = await checkThemeQuota(userId);
    if (quotaError) return quotaError;

    const { name, styles } = validation.data;
    const newThemeId = cuid();
    const now = new Date();

    const [insertedTheme] = await db
      .insert(themeTable)
      .values({
        id: newThemeId,
        userId: userId,
        name: name,
        styles: styles,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // v1：创建即第一版，之后每次保存各记一版（保留最近 MAX_THEME_VERSIONS 版）
    await recordThemeVersion(insertedTheme.id, insertedTheme.name, insertedTheme.styles);

    return actionSuccess(insertedTheme);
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

    const quotaError = await checkThemeQuota(userId);
    if (quotaError) return quotaError;

    const now = new Date();
    // 保留「副本」后缀不被截断：名称上限 50，后缀占 3 个字符
    const name = `${source.name.slice(0, 47)} 副本`;

    const [inserted] = await db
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

    await recordThemeVersion(inserted.id, inserted.name, inserted.styles);

    return actionSuccess(inserted);
  } catch (error) {
    logError(error as Error, { action: "forkTheme", themeId });
    throw error;
  }
}

export async function updateTheme(
  formData: { id: string; name?: string; styles?: ThemeStyles },
  options?: { actingUserId?: string }
) {
  try {
    const userId = options?.actingUserId ?? (await getCurrentUserId());

    // 同样先补默认值再校验（只有传了 styles 时才需要）
    const validation = updateThemeSchema.safeParse(
      formData.styles
        ? {
            ...formData,
            styles: mergeThemeStylesWithDefaults({
              light: formData.styles.light,
              dark: formData.styles.dark,
              brands: formData.styles.brands,
            }),
          }
        : formData
    );
    if (!validation.success) {
      throw new ValidationError("Invalid input", validation.error.format());
    }

    const { id: themeId, name, styles } = validation.data;

    if (!name && !styles) {
      throw new ValidationError("No update data provided");
    }

    const updateData: Partial<typeof themeTable.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (name) updateData.name = name;
    if (styles) updateData.styles = styles;

    const [updatedTheme] = await db
      .update(themeTable)
      .set(updateData)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .returning();

    if (!updatedTheme) {
      throw new ThemeNotFoundError("Theme not found or not owned by user");
    }

    await recordThemeVersion(updatedTheme.id, updatedTheme.name, updatedTheme.styles);

    return updatedTheme;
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

    return deletedTheme;
  } catch (error) {
    logError(error as Error, { action: "deleteTheme", themeId });
    throw error;
  }
}
