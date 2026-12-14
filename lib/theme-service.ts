import { randomUUID } from "node:crypto";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import type { DbExecutor } from "@/db";
import { communityTheme, theme as themeTable } from "@/db/schema";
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
  const newThemeId = randomUUID();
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
      if (!insertedTheme) throw new Error("主题写入失败：insert 未返回行");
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

/**
 * 复制可见主题为当前用户副本（写事务留在服务层，action 只做可见性/安全校验）。
 */
export async function forkThemeForUser(
  userId: string,
  source: { name: string; styles: ThemeStyles }
): Promise<ActionResult<typeof themeTable.$inferSelect>> {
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
          id: randomUUID(),
          userId,
          name,
          styles: source.styles,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      if (!inserted) throw new Error("主题写入失败：insert 未返回行");
      return { inserted };
    }
  );

  if ("quotaError" in result) return result.quotaError;

  await recordThemeVersion(result.inserted.id, result.inserted.name, result.inserted.styles);

  return actionSuccess(result.inserted);
}

/**
 * 删除本用户名下的主题；返回被删行的 id/name，未命中返回 null。
 */
export async function deleteThemeForUser(
  userId: string,
  themeId: string
): Promise<{ id: string; name: string } | null> {
  const [deleted] = await db
    .delete(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
    .returning({ id: themeTable.id, name: themeTable.name });
  return deleted ?? null;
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

/** 读路径：用户自己的主题分页（v1 GET 与私有索引共用同一份分页口径）。 */
export async function listThemesForUser(userId: string, limit: number, offset: number) {  const where = eq(themeTable.userId, userId);
  const [totalRow] = await db.select({ count: count() }).from(themeTable).where(where);

  const rows = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      styles: themeTable.styles,
      createdAt: themeTable.createdAt,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .where(where)
    .orderBy(desc(themeTable.updatedAt))
    .limit(limit)
    .offset(offset);

  return { rows, total: Number(totalRow?.count ?? 0) };
}

/** 读路径：按归属取单条主题；不存在或不属于该用户都返回 null（不泄露存在性）。 */
export async function getThemeForUser(userId: string, themeId: string) {
  const [theme] = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      styles: themeTable.styles,
      createdAt: themeTable.createdAt,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
    .limit(1);
  return theme ?? null;
}

/** 私有索引：用户自己的未发布主题（已发布主题走公开索引，不重复列出）。 */
export async function listUnpublishedThemesForUser(userId: string) {
  return db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .leftJoin(communityTheme, eq(themeTable.id, communityTheme.themeId))
    .where(and(eq(themeTable.userId, userId), isNull(communityTheme.id)))
    .orderBy(desc(themeTable.updatedAt));
}

/** 站点地图：社区索引里已发布的主题（与 getPublicTheme 同一可见性口径）。 */
export async function listPublishedThemeSummaries() {
  return db
    .select({ themeId: themeTable.id, updatedAt: themeTable.updatedAt })
    .from(themeTable)
    .innerJoin(communityTheme, eq(communityTheme.themeId, themeTable.id))
    .orderBy(desc(communityTheme.publishedAt));
}

/** 编辑器列表：用户自己的主题 + 是否已发布到社区（只读查询，不下发到 action）。 */
export async function listThemesWithPublishStateForUser(userId: string) {
  return db
    .select({
      id: themeTable.id,
      userId: themeTable.userId,
      name: themeTable.name,
      styles: themeTable.styles,
      createdAt: themeTable.createdAt,
      updatedAt: themeTable.updatedAt,
      isPublished: sql<boolean>`${communityTheme.id} is not null`.as("is_published"),
    })
    .from(themeTable)
    .leftJoin(communityTheme, eq(themeTable.id, communityTheme.themeId))
    .where(eq(themeTable.userId, userId));
}

/** 公开读取：只有已发布到社区的主题；不存在返回 null（由 action 转成 404）。 */
export async function getPublishedTheme(themeId: string) {
  const [published] = await db
    .select({ theme: themeTable })
    .from(themeTable)
    .innerJoin(communityTheme, eq(communityTheme.themeId, themeTable.id))
    .where(eq(themeTable.id, themeId))
    .limit(1);
  return published?.theme ?? null;
}

/** 按归属取完整主题行：不存在或不属于该用户都返回 null（不泄露存在性）。 */
export async function getOwnedTheme(userId: string, themeId: string) {
  const [owned] = await db
    .select()
    .from(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
    .limit(1);
  return owned ?? null;
}
