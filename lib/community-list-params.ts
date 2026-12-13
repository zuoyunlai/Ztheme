import type {
  CommunityFilterOption,
  CommunitySortOption,
  CommunityTimeRange,
} from "@/types/community";

export interface CommunityListParams {
  sort: CommunitySortOption;
  filter: CommunityFilterOption;
  tags: string[];
  timeRange: CommunityTimeRange;
}

const SORTS = ["popular", "newest", "oldest"] as const;
const FILTERS = ["all", "mine", "liked"] as const;
const TIME_RANGES = ["weekly", "monthly", "all"] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T
): T {
  const candidate = one(value);
  return candidate && (allowed as readonly string[]).includes(candidate)
    ? (candidate as T)
    : fallback;
}

function parseTags(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (!raw) return [];
  return raw
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** 与客户端 nuqs 参数保持一致，供服务端首屏取数使用。 */
export function parseCommunityListParams(searchParams: SearchParams): CommunityListParams {
  return {
    sort: pick(searchParams.sort, SORTS, "popular"),
    filter: pick(searchParams.filter, FILTERS, "all"),
    tags: parseTags(searchParams.tags),
    timeRange: pick(searchParams.t, TIME_RANGES, "all"),
  };
}

/** 时间范围只在热门排序下生效，与 useCommunityThemes 的调用口径一致。 */
export function effectiveCommunityTimeRange(
  sort: CommunitySortOption,
  timeRange: CommunityTimeRange
): CommunityTimeRange {
  return sort === "popular" ? timeRange : "all";
}
