import cuid from "cuid";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { MAX_FREE_THEMES } from "@/lib/constants";
import { getMyActiveSubscription } from "@/lib/subscription";
import { recordThemeVersion } from "@/lib/theme-version-service";
import {
  ErrorCode,
  ThemeNotFoundError,
  ValidationError,
  actionError,
  actionSuccess,
  type ActionResult,
} from "@/types/errors";
import { themeStylesSchema, type ThemeStyles } from "@/types/theme";
import { assertThemeValuesSafe } from "@/utils/theme-value-guard";
import { mergeThemeStylesWithDefaults } from "@/utils/theme-styles";

/**
 * 主题写路径的核心实现。
 *
 * 身份（userId）必须由调用方在校验过会话/Bearer token 之后显式传入，
 * **绝不能**把它做成 Server Action 的可序列化参数——客户端能控制参数就意味着越权。
 */

/**
 * 主题数量上限：免费用户 MAX_FREE_THEMES 个，订阅用户不限。
 * createTheme 与 forkTheme 共用，避免两条创建路径口径漂移。
 */
export async function checkThemeQuota(userId: string) {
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

export async function createThemeForUser(
  userId: string,
  formData: { name: string; styles: ThemeStyles }
): Promise<ActionResult<typeof themeTable.$inferSelect>> {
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

  // 值域校验：字体/长度/透明度/颜色逃逸字符都不能进库
  assertThemeValuesSafe(validation.data.styles);

  const quotaError = await checkThemeQuota(userId);
  if (quotaError) return quotaError;

  const { name, styles } = validation.data;
  const newThemeId = cuid();
  const now = new Date();

  const [insertedTheme] = await db
    .insert(themeTable)
    .values({
      id: newThemeId,
      userId,
      name,
      styles,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  // v1：创建即第一版，之后每次保存各记一版（保留最近 MAX_THEME_VERSIONS 版）
  await recordThemeVersion(insertedTheme.id, insertedTheme.name, insertedTheme.styles);

  return actionSuccess(insertedTheme);
}

export async function updateThemeForUser(
  userId: string,
  formData: { id: string; name?: string; styles?: ThemeStyles }
): Promise<typeof themeTable.$inferSelect> {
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

  if (styles) assertThemeValuesSafe(styles);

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
}
