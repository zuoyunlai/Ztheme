import { ThemeStyles } from "@/types/theme";

export interface CommunityThemeAuthor {
  id: string;
  name: string;
  image: string | null;
}

export interface CommunityTheme {
  id: string;
  themeId: string;
  name: string;
  styles: ThemeStyles;
  author: CommunityThemeAuthor;
  likeCount: number;
  isLikedByMe: boolean;
  publishedAt: string;
  tags: string[];
  /** 社区溯源：许可（历史行由读侧兜底成 unknown）。 */
  license: string;
  /** 社区溯源：来源链接（历史行可能为 null）。 */
  sourceUrl: string | null;
}

export type CommunitySortOption = "popular" | "newest" | "oldest";
export type CommunityTimeRange = "weekly" | "monthly" | "all";
export type CommunityFilterOption = "all" | "mine" | "liked";

export interface CommunityThemesResponse {
  themes: CommunityTheme[];
  nextCursor: string | number | null;
}
