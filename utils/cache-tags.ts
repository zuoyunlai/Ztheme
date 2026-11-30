/**
 * 公开缓存的标签单一真源。
 *
 * 读写两侧都从这里取：unstable_cache 的 tags 与 revalidateTag 共用常量，
 * 新增缓存点或写路径时只改一处，避免「加了缓存却忘了失效」。
 */
export const CACHE_TAGS = {
  /** 社区主题列表、详情、徽章等所有按主题的公开缓存 */
  communityThemes: "community-themes",
  /** 社区标签聚合计数 */
  communityTagCounts: "community-tag-counts",
} as const;
