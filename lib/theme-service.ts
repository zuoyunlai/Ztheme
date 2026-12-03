import cuid from "cuid";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import type { DbExecutor } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { MAX_FREE_THEMES } from "@/lib/constants";
import { themeLimitMessage } from "@/utils/pro-upsell";
import { isProUser } from "@/lib/entitlements";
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
 * createTheme 与 forkTheme 共用。
 *
 * 必须在事务里调用：先对用户行加 FOR UPDATE 锁，同一用户的并发创建在这里
 * 排队，再计数；否则两个请求会同时看到「还差一个」而双双插入，突破上限。
 */
export async function lockUserAndCheckThemeQuota(
  executor: DbExecutor,
  userId: string
): Promise<ActionResult<never> | null> {
  await executor.execute(sql`select id from "user" where id = ${userId} for update`);

  const [row] = await executor
    .select({ value: count() })
    .from(themeTable)
    .where(eq(themeTable.userId, userId));
  const themeCount = Number(row?.value ?? 0);

  if (themeCount < MAX_FREE_THEMES) return null;

  // 权益判定统一走 entitlements：含「到期即回收」，不看订阅状态字段的残留值。
  if (await isProUser(userId, executor)) return null;

  return actionError(
    ErrorCode.THEME_LIMIT_REACHED,
    themeLimitMessage(MAX_FREE_THEMES)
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

  const { name, styles } = validation.data;
  const newThemeId = cuid();
  const now = new Date();

  const result = await db.transaction(
    async (
      tx
    ): Promise<
      | { quotaError: ActionResult<never> }
      | { insertedTheme: typeof themeTable.$inferSelect }
    > => {
      const quotaError = await lockUserAndCheckThemeQuota(tx, userId);
      if (quotaError) return { quotaError };

      const [insertedTheme] = await tx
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
      return { insertedTheme };
    }
  );

  if ("quotaError" in result) return result.quotaError;

  // v1：创建即第一版，之后每次保存各记一版（保留最近 MAX_THEME_VERSIONS 版）
  await recordThemeVersion(
    result.insertedTheme.id,
    result.insertedTheme.name,
    result.insertedTheme.styles
  );

  return actionSuccess(result.insertedTheme);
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
