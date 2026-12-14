import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  communityTheme,
  communityThemeTag,
  theme as themeTable,
  themeLike,
  user as userTable,
} from "@/db/schema";
import { UnauthorizedError } from "@/types/errors";
import type { CommunityTheme, CommunityThemesResponse } from "@/types/community";
import { UNKNOWN_LICENSE } from "@/utils/license-id";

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

/**
 * 社区列表的只读查询。
 *
 * 放在服务层而不是 action：action 只做 zod 校验、缓存包装与错误映射。
 * userId 为 null 表示匿名；filter=mine/liked 时由这里抛 UnauthorizedError，
 * 与之前的 action 行为一致。
 */
export async function listCommunityThemesForViewer(
  sort: string,
  cursor: string | number | null,
  limit: number,
  filter: string,
  tags: string[],
  userId: string | null,
  timeRange: string = "all"
): Promise<CommunityThemesResponse> {
  const fetchLimit = limit + 1;
  const conditions = [];

  if (filter === "mine") {
    if (!userId) throw new UnauthorizedError();
    conditions.push(eq(communityTheme.userId, userId));
  }

  if (filter === "liked") {
    if (!userId) throw new UnauthorizedError();
    conditions.push(
      sql`exists(select 1 from theme_like where theme_like.theme_id = ${communityTheme.id} and theme_like.user_id = ${userId})`
    );
  }

  if (tags.length > 0) {
    conditions.push(
      sql`exists(select 1 from community_theme_tag where community_theme_tag.community_theme_id = ${communityTheme.id} and community_theme_tag.tag in (${sql.join(
        tags.map((t) => sql`${t}`),
        sql`, `
      )}))`
    );
  }

  // For weekly/monthly popular sort, filter to themes published within the time range
  if (sort === "popular" && timeRange !== "all") {
    const intervalSql = timeRange === "weekly" ? sql`interval '7 days'` : sql`interval '30 days'`;
    conditions.push(sql`${communityTheme.publishedAt} > now() - ${intervalSql}`);
  }

  const selectFields = {
    id: communityTheme.id,
    themeId: communityTheme.themeId,
    publishedAt: communityTheme.publishedAt,
    themeName: themeTable.name,
    themeStyles: themeTable.styles,
    authorId: userTable.id,
    authorName: userTable.name,
    authorImage: userTable.image,
    likeCount: communityTheme.likeCount,
    license: communityTheme.license,
    sourceUrl: communityTheme.sourceUrl,
    ...(userId
      ? {
          isLikedByMe: sql<boolean>`exists(
            select 1 from theme_like
            where theme_like.theme_id = ${communityTheme.id}
            and theme_like.user_id = ${userId}
          )`.as("is_liked_by_me"),
        }
      : {}),
  };

  const baseQuery = db
    .select(selectFields)
    .from(communityTheme)
    .innerJoin(themeTable, eq(communityTheme.themeId, themeTable.id))
    .innerJoin(userTable, eq(communityTheme.userId, userTable.id));

  let results;

  if (sort === "popular") {
    const offset = typeof cursor === "number" ? cursor : 0;
    results = await baseQuery
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(communityTheme.likeCount), desc(communityTheme.publishedAt))
      .limit(fetchLimit)
      .offset(offset);
  } else if (sort === "newest") {
    if (cursor && typeof cursor === "string") {
      conditions.push(sql`${communityTheme.publishedAt} < ${cursor}`);
    }
    results = await baseQuery
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(communityTheme.publishedAt))
      .limit(fetchLimit);
  } else {
    if (cursor && typeof cursor === "string") {
      conditions.push(sql`${communityTheme.publishedAt} > ${cursor}`);
    }
    results = await baseQuery
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(communityTheme.publishedAt))
      .limit(fetchLimit);
  }

  const hasMore = results.length > limit;
  const themes = results.slice(0, limit);

  let nextCursor: string | number | null = null;
  if (hasMore) {
    if (sort === "popular") {
      nextCursor = (typeof cursor === "number" ? cursor : 0) + limit;
    } else {
      const lastTheme = themes[themes.length - 1];
      if (lastTheme) nextCursor = lastTheme.publishedAt.toISOString();
    }
  }

  const communityThemeIds = themes.map((t) => t.id);
  const tagsRows =
    communityThemeIds.length > 0
      ? await db
          .select({
            communityThemeId: communityThemeTag.communityThemeId,
            tag: communityThemeTag.tag,
          })
          .from(communityThemeTag)
          .where(inArray(communityThemeTag.communityThemeId, communityThemeIds))
      : [];

  const tagsMap = new Map<string, string[]>();
  for (const row of tagsRows) {
    const existing = tagsMap.get(row.communityThemeId) ?? [];
    existing.push(row.tag);
    tagsMap.set(row.communityThemeId, existing);
  }

  const mappedThemes: CommunityTheme[] = themes.map((row) => ({
    id: row.id,
    themeId: row.themeId,
    name: row.themeName,
    styles: row.themeStyles,
    author: {
      id: row.authorId,
      name: row.authorName,
      image: row.authorImage,
    },
    likeCount: Number(row.likeCount),
    isLikedByMe: "isLikedByMe" in row ? Boolean(row.isLikedByMe) : false,
    publishedAt: row.publishedAt.toISOString(),
    tags: tagsMap.get(row.id) ?? [],
    license: row.license ?? UNKNOWN_LICENSE,
    sourceUrl: row.sourceUrl ?? null,
  }));

  return { themes: mappedThemes, nextCursor };
}

/** 详情页的社区溯源信息；不存在返回 null。 */
export async function getCommunityDataForThemeForViewer(
  themeId: string,
  userId: string | null
): Promise<{
  communityThemeId: string;
  author: { id: string; name: string; image: string | null };
  likeCount: number;
  isLikedByMe: boolean;
  publishedAt: string;
  tags: string[];
  sourceUrl: string | null;
  license: string;
  attribution: string | null;
} | null> {
  const [result] = await db
    .select({
      id: communityTheme.id,
      publishedAt: communityTheme.publishedAt,
      authorId: userTable.id,
      authorName: userTable.name,
      authorImage: userTable.image,
      likeCount: communityTheme.likeCount,
      sourceUrl: communityTheme.sourceUrl,
      license: communityTheme.license,
      attribution: communityTheme.attribution,
      ...(userId
        ? {
            isLikedByMe: sql<boolean>`exists(
              select 1 from theme_like
              where theme_like.theme_id = ${communityTheme.id}
              and theme_like.user_id = ${userId}
            )`.as("is_liked_by_me"),
          }
        : {}),
    })
    .from(communityTheme)
    .innerJoin(userTable, eq(communityTheme.userId, userTable.id))
    .where(eq(communityTheme.themeId, themeId))
    .limit(1);

  if (!result) return null;

  const tagRows = await db
    .select({ tag: communityThemeTag.tag })
    .from(communityThemeTag)
    .where(eq(communityThemeTag.communityThemeId, result.id));

  return {
    communityThemeId: result.id,
    author: {
      id: result.authorId,
      name: result.authorName,
      image: result.authorImage,
    },
    likeCount: Number(result.likeCount),
    isLikedByMe: "isLikedByMe" in result ? Boolean(result.isLikedByMe) : false,
    publishedAt: result.publishedAt.toISOString(),
    tags: tagRows.map((r) => r.tag),
    sourceUrl: result.sourceUrl ?? null,
    license: result.license ?? UNKNOWN_LICENSE,
    attribution: result.attribution ?? null,
  };
}

/** 当前用户已发布到社区的主题 id。 */
export async function listPublishedThemeIdsForUser(userId: string): Promise<string[]> {
  const published = await db
    .select({ themeId: communityTheme.themeId })
    .from(communityTheme)
    .where(eq(communityTheme.userId, userId));
  return published.map((p) => p.themeId);
}

/** 按 themeId 取社区行（发布前的重复发布检查）。 */
export async function getCommunityThemeByThemeId(themeId: string) {
  const [row] = await db
    .select()
    .from(communityTheme)
    .where(eq(communityTheme.themeId, themeId))
    .limit(1);
  return row ?? null;
}

/** 按 themeId + userId 取社区行 id（标签/来源更新的归属校验）。 */
export async function getCommunityThemeIdForOwner(
  userId: string,
  themeId: string
): Promise<string | null> {
  const [row] = await db
    .select({ id: communityTheme.id })
    .from(communityTheme)
    .where(and(eq(communityTheme.themeId, themeId), eq(communityTheme.userId, userId)))
    .limit(1);
  return row?.id ?? null;
}

/** 标签计数（缓存包装由 action 负责）。 */
export async function listCommunityTagCounts(): Promise<{ tag: string; count: number }[]> {
  const rows = await db
    .select({
      tag: communityThemeTag.tag,
      count: count().as("tag_count"),
    })
    .from(communityThemeTag)
    .groupBy(communityThemeTag.tag)
    .orderBy(sql`tag_count desc`);

  return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
}
