"use server";

import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  getCommunityDataForThemeForViewer,
  getCommunityThemeByThemeId,
  getCommunityThemeIdForOwner,
  insertCommunityThemeWithTags,
  listCommunityTagCounts,
  listCommunityThemesForViewer,
  listPublishedThemeIdsForUser,
  replaceCommunityThemeTags,
  toggleThemeLikeForUser,
  unpublishThemeForUser,
  updateCommunityAttributionForUser,
} from "@/lib/community-theme-service";
import { getOwnedTheme } from "@/lib/theme-service";
import {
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
import { getCurrentSession, logError, getCurrentUserId } from "@/lib/shared";
import {
  ATTRIBUTION_NOTE_MAX,
  isAllowedLicense,
  isAttributionSourceUrl,
  normalizeAttribution,
  type AttributionInput,
} from "@/utils/license-id";
import type {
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
    const session = await getCurrentSession();
    return session?.user?.id ?? null;
  } catch {
    return null;
  }
}

const getCommunityThemesSchema = z.object({
  sort: z.enum(["popular", "newest", "oldest"]).default("popular"),
  cursor: z.union([z.string(), z.number()]).optional(),
  limit: z.number().min(1).max(50).default(COMMUNITY_THEMES_PAGE_SIZE),
  filter: z.enum(["all", "mine", "liked"]).default("all"),
  tags: z.array(z.string().min(1).max(64)).max(20).default([]),
  timeRange: z.enum(["weekly", "monthly", "all"]).default("all"),
});

// 列表查询已下沉到 lib/community-theme-service；这里只保留缓存包装与 action 语义。
const getCachedCommunityThemes = unstable_cache(
  listCommunityThemesForViewer,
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
    const existingTheme = await getOwnedTheme(userId, themeId);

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
    const existing = await getCommunityThemeByThemeId(themeId);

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

    const id = randomUUID();
    const normalizedAttribution = assertAttribution(attribution);
    await insertCommunityThemeWithTags({
      id,
      themeId,
      userId,
      tags: validTags,
      publishedAt: new Date(),
      attribution: normalizedAttribution,
    });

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

    const deleted = await unpublishThemeForUser(userId, themeId);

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

    // 由「是否真的删/插成功」驱动计数的逻辑在服务层，action 只负责缓存失效。
    const result = await toggleThemeLikeForUser(userId, communityThemeId);
    revalidateTag(CACHE_TAGS.communityThemes, { expire: 0 });
    return actionSuccess(result);
  } catch (error) {
    logError(error as Error, {
      action: "toggleLikeTheme",
      communityThemeId,
    });
    throw error;
  }
}

const getCachedCommunityDataForTheme = unstable_cache(
  getCommunityDataForThemeForViewer,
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

    return await listPublishedThemeIdsForUser(userId);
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
    const ct = await getCommunityThemeIdForOwner(userId, themeId);

    if (!ct) {
      throw new ThemeNotFoundError(
        "Published theme not found or not owned by user"
      );
    }

    // 整组替换必须在一个事务里：删除成功后插入失败时，不能让主题丢掉全部标签
    await replaceCommunityThemeTags(ct, validTags);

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

    const ct = await getCommunityThemeIdForOwner(userId, themeId);

    if (!ct) {
      throw new ThemeNotFoundError("Published theme not found or not owned by user");
    }

    await updateCommunityAttributionForUser(ct, normalized);

    invalidateCommunityThemes();

    return actionSuccess(normalized);
  } catch (error) {
    logError(error as Error, { action: "updateCommunityAttribution", themeId });
    throw error;
  }
}

const getCachedTagCounts = unstable_cache(
  listCommunityTagCounts,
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
