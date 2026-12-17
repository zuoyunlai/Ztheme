import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { communityTheme } from "@/db/schema";
import { COMMUNITY_THEME_TAGS, MAX_TAGS_PER_THEME } from "@/lib/constants";
import { ValidationError } from "@/types/errors";

/**
 * 社区主题的写路径共用逻辑。
 *
 * 标签校验与「本人已发布的社区主题」归属查询此前在 actions/community-themes.ts 里
 * 各写了两遍（发布 / 改标签 / 改归属三处），改一处就会让口径分叉：
 * 比如标签上限调了，发布拦得住而改标签拦不住。
 */

/**
 * 校验标签选择：超量直接拒绝，非法标签静默丢弃。
 *
 * 静默丢弃而非报错：调用方可能来自 AI 建议（本来就有杂项标签）。
 */
export function validateCommunityThemeTags(tags: string[]): string[] {
  if (tags.length > MAX_TAGS_PER_THEME) {
    throw new ValidationError(`You can select at most ${MAX_TAGS_PER_THEME} tags`);
  }
  return tags.filter((tag): tag is string =>
    (COMMUNITY_THEME_TAGS as readonly string[]).includes(tag)
  );
}

/**
 * 归属查询：当前用户**已发布**的社区主题行。
 *
 * 不存在或不属于该用户都返回 null（不泄露存在性）。
 */
export async function findOwnedCommunityTheme(
  userId: string,
  themeId: string
): Promise<{ id: string } | null> {
  const [owned] = await db
    .select({ id: communityTheme.id })
    .from(communityTheme)
    .where(
      and(eq(communityTheme.themeId, themeId), eq(communityTheme.userId, userId))
    )
    .limit(1);
  return owned ?? null;
}
