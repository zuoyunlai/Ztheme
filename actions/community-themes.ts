"use server";

import { z } from "zod";
import { db } from "@/db";
import {
  communityTheme,
  communityThemeTag,
  themeLike,
  theme as themeTable,
  user as userTable,
} from "@/db/schema";
import { eq, and, desc, asc, sql, count, inArray } from "drizzle-orm";
import cuid from "cuid";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import {
  UnauthorizedError,
  ValidationError,
  ThemeNotFoundError,
  ErrorCode,
  actionError,
  actionSuccess,
  type ActionResult,
} from "@/types/errors";
import {
  COMMUNITY_THEMES_PAGE_SIZE,
  COMMUNITY_THEME_TAGS,
  MAX_TAGS_PER_THEME,
} from "@/lib/constants";
import { logError } from "@/lib/shared";
import {
  ATTRIBUTION_NOTE_MAX,
  isAllowedLicense,
  isAttributionSourceUrl,
  normalizeAttribution,
  UNKNOWN_LICENSE,
  type AttributionInput,
} from "@/utils/license-id";
import type {
  CommunityTheme,
  CommunitySortOption,
  CommunityFilterOption,
  CommunityTimeRange,
  CommunityThemesResponse,
} from "@/types/community";
// Next 16 起 revalidateTag 必须带 profile。{ expire: 0 } 等价于 15 的立即失效
// （官方：profile 解析为 expire: 0 时与 updateTag 行为一致），保持用户发布/点赞后立刻可见。
import { unstable_cache, revalidateTag } from "next/cache";
import { rateLimit } from "@/lib/rate-limit";
import { evaluateThemeContrast } from "@/utils/contrast-check";
import { summarizeThemeContrastApca } from "@/utils/contrast-apca-config";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { assertThemeValuesSafe } from "@/utils/theme-value-guard";
import { CACHE_TAGS } from "@/utils/cache-tags";

/**
 * 社区主题的写路径统一失效入口。
 *
 * 列表、详情、徽章、标签计数都挂在同一组 tag 上；发布/下架/编辑标签时
 * 一次清掉两档，避免以后新增缓存点却漏掉某个写路径。
 */
function invalidateCommunityThemes() {
  revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });
  revalidateTag(CACHE_TAGS.communityTagCounts, { expire: 0 });
}


const ratelimit = { limit: 5, windowSeconds: 3600 };

async function getOptionalUserId(): Promise<string | null> {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

async function getCurrentUserId(): Promise<string> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }

  return session.user.id;
}

const getCommunityThemesSchema = z.object({
  sort: z.enum(["popular", "newest", "oldest"]).default("popular"),
  cursor: z.union([z.string(), z.number()]).optional(),
  limit: z.number().min(1).max(50).default(COMMUNITY_THEMES_PAGE_SIZE),
  filter: z.enum(["all", "mine", "liked"]).default("all"),
  tags: z.array(z.string().min(1).max(64)).max(20).default([]),
  timeRange: z.enum(["weekly", "monthly", "all"]).default("all"),
});

// Core query logic for community themes (no headers() access — cacheable)
async function fetchCommunityThemesCore(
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
    const intervalSql =
      timeRange === "weekly"
        ? sql`interval '7 days'`
        : sql`interval '30 days'`;
    conditions.push(
      sql`${communityTheme.publishedAt} > now() - ${intervalSql}`
    );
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
      nextCursor = lastTheme.publishedAt.toISOString();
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
          .where(
            inArray(communityThemeTag.communityThemeId, communityThemeIds)
          )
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

const getCachedCommunityThemes = unstable_cache(
  fetchCommunityThemesCore,
  [CACHE_TAGS.communityThemes],
  { revalidate: 60, tags: [CACHE_TAGS.communityThemes] }
);

export async function getCommunityThemes(
  sort: CommunitySortOption = "popular",
  cursor?: string | number,
  limit: number = COMMUNITY_THEMES_PAGE_SIZE,
  filter: CommunityFilterOption = "all",
  tags: string[] = [],
  timeRange: CommunityTimeRange = "all"
): Promise<CommunityThemesResponse> {
  try {
    const validation = getCommunityThemesSchema.safeParse({
      sort,
      cursor,
      limit,
      filter,
      tags,
      timeRange,
    });
    if (!validation.success) {
      throw new ValidationError("Invalid input", validation.error.format());
    }

    const userId = await getOptionalUserId();
    return getCachedCommunityThemes(
      sort,
      cursor ?? null,
      limit,
      filter,
      tags,
      userId,
      timeRange
    );
  } catch (error) {
    logError(error as Error, { action: "getCommunityThemes", sort, cursor });
    throw error;
  }
}

/**
 * 社区主题的来源/许可校验（与内置预设台账同一套白名单）。
 *
 * 口径：允许 `unknown` / `nonfree` 显式存在——要求的是「表态」，不是「必须有授权」。
 * 只做格式校验，不参与任何权限判定；入库值由 normalizeAttribution 统一（空 → unknown）。
 */
function assertAttribution(input: AttributionInput | undefined) {
  const normalized = normalizeAttribution(input);
  if (!isAllowedLicense(normalized.license)) {
    throw new ValidationError(
      "许可必须是 SPDX 标识符、unknown 或 nonfree（收到：" + normalized.license + "）"
    );
  }
  if (!isAttributionSourceUrl(normalized.sourceUrl ?? "")) {
    throw new ValidationError("来源必须是 http(s) 链接或留空");
  }
  if (normalized.attribution && normalized.attribution.length > ATTRIBUTION_NOTE_MAX) {
    throw new ValidationError("归属说明最多 " + ATTRIBUTION_NOTE_MAX + " 字");
  }
  return normalized;
}

export async function publishTheme(
  themeId: string,
  tags: string[] = [],
  attribution?: AttributionInput
): Promise<ActionResult<{ id: string; contrast: { fails: string[]; warns: string[] } }>> {
  try {
    const userId = await getCurrentUserId();

    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    // Validate tags
    if (tags.length > MAX_TAGS_PER_THEME) {
      throw new ValidationError(
        `You can select at most ${MAX_TAGS_PER_THEME} tags`
      );
    }
    const validTags = tags.filter((t): t is string =>
      (COMMUNITY_THEME_TAGS as readonly string[]).includes(t)
    );

    // Verify theme ownership
    const [existingTheme] = await db
      .select()
      .from(themeTable)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .limit(1);

    if (!existingTheme) {
      throw new ThemeNotFoundError("Theme not found or not owned by user");
    }

    // publish 是恶意主题流向公开面的最后一关：历史数据可能绕过写入门槛
    try {
      assertThemeValuesSafe(existingTheme.styles);
    } catch (error) {
      if (error instanceof ValidationError) {
        return actionError(
          ErrorCode.VALIDATION_ERROR,
          "主题包含不安全的令牌值，已拒绝发布"
        );
      }
      throw error;
    }

    // 发布前跑一遍对比度规则：只提示，不阻断（规则默认不挡创作者，
    // 这也是 data/preset-checks.json 的同一套阈值，与 check:presets / CLI 一致）
    const contrast = evaluateThemeContrast(
      existingTheme.styles,
      PRESET_CHECKS.pairs,
      PRESET_CHECKS.boundary
    );
    // 第二道门：WCAG 放行但感知对比度不足的配对（只提示，同样不阻断）
    const apca = summarizeThemeContrastApca(existingTheme.styles);

    // Check not already published
    const [existing] = await db
      .select()
      .from(communityTheme)
      .where(eq(communityTheme.themeId, themeId))
      .limit(1);

    if (existing) {
      return actionError(
        ErrorCode.ALREADY_PUBLISHED,
        "This theme is already published to the community."
      );
    }

    // Rate limit
    if (process.env.NODE_ENV !== "development") {
      const { success } = await rateLimit(`publish:${userId}`, ratelimit);
      if (!success) {
        return actionError(
          ErrorCode.UNKNOWN_ERROR,
          "You're publishing too fast. Please try again later."
        );
      }
    }

    const id = cuid();
    const normalizedAttribution = assertAttribution(attribution);
    await db.insert(communityTheme).values({
      id,
      themeId,
      userId,
      publishedAt: new Date(),
      ...normalizedAttribution,
    });

    if (validTags.length > 0) {
      try {
        await db.insert(communityThemeTag).values(
          validTags.map((tag) => ({
            communityThemeId: id,
            tag,
          }))
        );
      } catch (tagError) {
        // Roll back the community theme row if tags insert fails
        await db.delete(communityTheme).where(eq(communityTheme.id, id));
        throw tagError;
      }
    }

    invalidateCommunityThemes();

    return actionSuccess({ id, contrast, apca });
  } catch (error) {
    logError(error as Error, { action: "publishTheme", themeId });
    throw error;
  }
}

export async function unpublishTheme(
  themeId: string
): Promise<ActionResult<{ success: boolean }>> {
  try {
    const userId = await getCurrentUserId();

    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    const [deleted] = await db
      .delete(communityTheme)
      .where(
        and(
          eq(communityTheme.themeId, themeId),
          eq(communityTheme.userId, userId)
        )
      )
      .returning({ id: communityTheme.id });

    if (!deleted) {
      throw new ThemeNotFoundError(
        "Published theme not found or not owned by user"
      );
    }

    invalidateCommunityThemes();

    return actionSuccess({ success: true });
  } catch (error) {
    logError(error as Error, { action: "unpublishTheme", themeId });
    throw error;
  }
}

export async function toggleLikeTheme(
  communityThemeId: string
): Promise<ActionResult<{ liked: boolean; likeCount: number }>> {
  try {
    const userId = await getCurrentUserId();

    if (!communityThemeId) {
      throw new ValidationError("Community theme ID required");
    }

    // 用「是否真的删/插成功」驱动计数，而不是先查再写：
    // 先查再写在并发下会两次读到同一状态，导致重复递减或主键冲突。
    const likeWhere = and(eq(themeLike.userId, userId), eq(themeLike.themeId, communityThemeId));

    const deleted = await db
      .delete(themeLike)
      .where(likeWhere)
      .returning({ userId: themeLike.userId });

    if (deleted.length > 0) {
      // 真的删掉了才减计数；没删到说明本来就没点赞
      const [updated] = await db
        .update(communityTheme)
        .set({
          likeCount: sql`GREATEST(${communityTheme.likeCount} - 1, 0)`,
        })
        .where(eq(communityTheme.id, communityThemeId))
        .returning({ likeCount: communityTheme.likeCount });

      revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });

      return actionSuccess({
        liked: false,
        likeCount: updated?.likeCount ?? 0,
      });
    }

    // 没删到 → 当前是未点赞状态，转为点赞；并发下已存在则幂等
    const inserted = await db
      .insert(themeLike)
      .values({
        userId,
        themeId: communityThemeId,
        createdAt: new Date(),
      })
      .onConflictDoNothing()
      .returning({ userId: themeLike.userId });

    if (inserted.length === 0) {
      const [current] = await db
        .select({ likeCount: communityTheme.likeCount })
        .from(communityTheme)
        .where(eq(communityTheme.id, communityThemeId))
        .limit(1);

      return actionSuccess({ liked: true, likeCount: current?.likeCount ?? 0 });
    }

    const [updated] = await db
      .update(communityTheme)
      .set({ likeCount: sql`${communityTheme.likeCount} + 1` })
      .where(eq(communityTheme.id, communityThemeId))
      .returning({ likeCount: communityTheme.likeCount });

    revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });

    return actionSuccess({
      liked: true,
      likeCount: updated?.likeCount ?? 0,
    });
  } catch (error) {
    logError(error as Error, {
      action: "toggleLikeTheme",
      communityThemeId,
    });
    throw error;
  }
}

async function fetchCommunityDataForThemeCore(
  themeId: string,
  userId: string | null
): Promise<{
  communityThemeId: string;
  author: { id: string; name: string; image: string | null };
  likeCount: number;
  isLikedByMe: boolean;
  publishedAt: string;
  tags: string[];
  /** 社区溯源三件套：历史行可能为 null，读侧按 unknown 展示（见 utils/license-id.ts）。 */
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
    isLikedByMe:
      "isLikedByMe" in result ? Boolean(result.isLikedByMe) : false,
    publishedAt: result.publishedAt.toISOString(),
    tags: tagRows.map((r) => r.tag),
    // 历史行三列为空：许可证按 unknown 兜底，来源/归属保持 null
    sourceUrl: result.sourceUrl ?? null,
    license: result.license ?? UNKNOWN_LICENSE,
    attribution: result.attribution ?? null,
  };
}

const getCachedCommunityDataForTheme = unstable_cache(
  fetchCommunityDataForThemeCore,
  ["community-theme-data"],
  { revalidate: 60, tags: [CACHE_TAGS.communityThemes] }
);

export async function getCommunityDataForTheme(
  themeId: string
): Promise<{
  communityThemeId: string;
  author: { id: string; name: string; image: string | null };
  likeCount: number;
  isLikedByMe: boolean;
  publishedAt: string;
  tags: string[];
  /** 社区溯源三件套：历史行可能为 null，读侧按 unknown 展示（见 utils/license-id.ts）。 */
  sourceUrl: string | null;
  license: string;
  attribution: string | null;
} | null> {
  try {
    const userId = await getOptionalUserId();
    return getCachedCommunityDataForTheme(themeId, userId);
  } catch (error) {
    logError(error as Error, {
      action: "getCommunityDataForTheme",
      themeId,
    });
    return null;
  }
}

export async function getMyPublishedThemeIds(): Promise<string[]> {
  try {
    const userId = await getCurrentUserId();

    const published = await db
      .select({ themeId: communityTheme.themeId })
      .from(communityTheme)
      .where(eq(communityTheme.userId, userId));

    return published.map((p) => p.themeId);
  } catch (error) {
    logError(error as Error, { action: "getMyPublishedThemeIds" });
    throw error;
  }
}

export async function updateCommunityThemeTags(
  themeId: string,
  tags: string[]
): Promise<ActionResult<{ tags: string[] }>> {
  try {
    const userId = await getCurrentUserId();

    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    if (tags.length > MAX_TAGS_PER_THEME) {
      throw new ValidationError(
        `You can select at most ${MAX_TAGS_PER_THEME} tags`
      );
    }

    const validTags = tags.filter((t): t is string =>
      (COMMUNITY_THEME_TAGS as readonly string[]).includes(t)
    );

    // Verify ownership via the community_theme row
    const [ct] = await db
      .select({ id: communityTheme.id })
      .from(communityTheme)
      .where(
        and(
          eq(communityTheme.themeId, themeId),
          eq(communityTheme.userId, userId)
        )
      )
      .limit(1);

    if (!ct) {
      throw new ThemeNotFoundError(
        "Published theme not found or not owned by user"
      );
    }

    // 整组替换必须在一个事务里：删除成功后插入失败时，不能让主题丢掉全部标签
    await db.transaction(async (tx) => {
      await tx
        .delete(communityThemeTag)
        .where(eq(communityThemeTag.communityThemeId, ct.id));

      if (validTags.length > 0) {
        await tx.insert(communityThemeTag).values(
          validTags.map((tag) => ({
            communityThemeId: ct.id,
            tag,
          }))
        );
      }
    });

    invalidateCommunityThemes();

    return actionSuccess({ tags: validTags });
  } catch (error) {
    logError(error as Error, {
      action: "updateCommunityThemeTags",
      themeId,
    });
    throw error;
  }
}

/**
 * 补填/修改已发布主题的来源与许可。
 *
 * 为什么需要它：三列是可空的，历史行与「发布时跳过的行」都得有第二次机会，
 * 否则字段只对发布那一刻有效，等于没做。
 */
export async function updateCommunityAttribution(
  themeId: string,
  attribution: AttributionInput
): Promise<
  ActionResult<{ license: string; sourceUrl: string | null; attribution: string | null }>
> {
  try {
    const userId = await getCurrentUserId();

    if (!themeId) {
      throw new ValidationError("Theme ID required");
    }

    const normalized = assertAttribution(attribution);

    const [ct] = await db
      .select({ id: communityTheme.id })
      .from(communityTheme)
      .where(
        and(
          eq(communityTheme.themeId, themeId),
          eq(communityTheme.userId, userId)
        )
      )
      .limit(1);

    if (!ct) {
      throw new ThemeNotFoundError("Published theme not found or not owned by user");
    }

    await db
      .update(communityTheme)
      .set({
        sourceUrl: normalized.sourceUrl,
        license: normalized.license,
        attribution: normalized.attribution,
      })
      .where(eq(communityTheme.id, ct.id));

    invalidateCommunityThemes();

    return actionSuccess(normalized);
  } catch (error) {
    logError(error as Error, { action: "updateCommunityAttribution", themeId });
    throw error;
  }
}

const getCachedTagCounts = unstable_cache(
  async () => {
    const rows = await db
      .select({
        tag: communityThemeTag.tag,
        count: count().as("tag_count"),
      })
      .from(communityThemeTag)
      .groupBy(communityThemeTag.tag)
      .orderBy(sql`tag_count desc`);

    return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
  },
  [CACHE_TAGS.communityTagCounts],
  { revalidate: 300, tags: [CACHE_TAGS.communityTagCounts] }
);

export async function getCommunityTagCounts(): Promise<
  { tag: string; count: number }[]
> {
  try {
    return getCachedTagCounts();
  } catch (error) {
    logError(error as Error, { action: "getCommunityTagCounts" });
    return [];
  }
}
