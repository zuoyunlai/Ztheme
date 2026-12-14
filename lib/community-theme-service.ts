import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { communityTheme, communityThemeTag, themeLike } from "@/db/schema";

/**
 * 社区主题的写事务。
 *
 * actions/ 只做鉴权、参数与结果映射；「主题行 + 标签行」要么都写成功，
 * 要么都不写——这类跨表写必须留在服务层，避免 action 里出现第二套事务。
 */
export async function insertCommunityThemeWithTags(input: {
  id: string;
  themeId: string;
  userId: string;
  tags: string[];
  publishedAt: Date;
  attribution?: {
    sourceUrl?: string | null;
    license?: string | null;
    attribution?: string | null;
  };
}): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(communityTheme).values({
      id: input.id,
      themeId: input.themeId,
      userId: input.userId,
      publishedAt: input.publishedAt,
      ...(input.attribution ?? {}),
    });

    if (input.tags.length > 0) {
      await tx.insert(communityThemeTag).values(
        input.tags.map((tag) => ({
          communityThemeId: input.id,
          tag,
        }))
      );
    }
  });
}

/** 整组替换标签：删除与插入同事务，失败不会让主题丢掉全部标签。 */
export async function replaceCommunityThemeTags(
  communityThemeId: string,
  tags: string[]
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(communityThemeTag)
      .where(eq(communityThemeTag.communityThemeId, communityThemeId));
    if (tags.length > 0) {
      await tx.insert(communityThemeTag).values(
        tags.map((tag) => ({ communityThemeId, tag }))
      );
    }
  });
}

/** 取消发布：按 themeId + userId 收口删除社区行。 */
export async function unpublishThemeForUser(
  userId: string,
  themeId: string
): Promise<boolean> {
  const [deleted] = await db
    .delete(communityTheme)
    .where(and(eq(communityTheme.themeId, themeId), eq(communityTheme.userId, userId)))
    .returning({ id: communityTheme.id });
  return Boolean(deleted);
}

/**
 * 点赞/取消点赞：由「是否真的删/插成功」驱动计数，避免先查再写在并发下重复递减。
 * 返回最新状态与计数，缓存失效由调用方负责。
 */
export async function toggleThemeLikeForUser(
  userId: string,
  communityThemeId: string
): Promise<{ liked: boolean; likeCount: number }> {
  const likeWhere = and(eq(themeLike.userId, userId), eq(themeLike.themeId, communityThemeId));

  const deleted = await db
    .delete(themeLike)
    .where(likeWhere)
    .returning({ userId: themeLike.userId });

  if (deleted.length > 0) {
    const [updated] = await db
      .update(communityTheme)
      .set({ likeCount: sql`GREATEST(${communityTheme.likeCount} - 1, 0)` })
      .where(eq(communityTheme.id, communityThemeId))
      .returning({ likeCount: communityTheme.likeCount });
    return { liked: false, likeCount: updated?.likeCount ?? 0 };
  }

  const inserted = await db
    .insert(themeLike)
    .values({ userId, themeId: communityThemeId, createdAt: new Date() })
    .onConflictDoNothing()
    .returning({ userId: themeLike.userId });

  if (inserted.length === 0) {
    const [current] = await db
      .select({ likeCount: communityTheme.likeCount })
      .from(communityTheme)
      .where(eq(communityTheme.id, communityThemeId))
      .limit(1);
    return { liked: true, likeCount: current?.likeCount ?? 0 };
  }

  const [updated] = await db
    .update(communityTheme)
    .set({ likeCount: sql`${communityTheme.likeCount} + 1` })
    .where(eq(communityTheme.id, communityThemeId))
    .returning({ likeCount: communityTheme.likeCount });

  return { liked: true, likeCount: updated?.likeCount ?? 0 };
}

/** 更新社区主题的来源/许可/归属说明。 */
export async function updateCommunityAttributionForUser(
  communityThemeId: string,
  data: { sourceUrl?: string | null; license?: string | null; attribution?: string | null }
): Promise<void> {
  await db
    .update(communityTheme)
    .set({
      sourceUrl: data.sourceUrl,
      license: data.license,
      attribution: data.attribution,
    })
    .where(eq(communityTheme.id, communityThemeId));
}
