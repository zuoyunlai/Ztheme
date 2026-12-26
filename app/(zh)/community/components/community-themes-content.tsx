"use client";

import { useCommunityThemes } from "@/hooks/themes";
import { useEditorStore } from "@/store/editor-store";
import type { ThemeEditorState } from "@/types/editor";
import type {
  CommunityFilterOption,
  CommunityThemesResponse,
  CommunityTimeRange,
  CommunityTheme,
} from "@/types/community";
import {
  useQueryState,
  parseAsStringLiteral,
  parseAsArrayOf,
  parseAsString,
} from "nuqs";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  COMMUNITY_FILTERS,
  COMMUNITY_SORTS,
  COMMUNITY_TIME_RANGES,
  effectiveCommunityTimeRange,
} from "@/lib/community-list-params";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Flame, Loader2, Info, SlidersHorizontal, ChevronDown, Check } from "lucide-react";
import { CommunityThemeCard } from "./community-theme-card";
import { CommunityThemePreviewDialog } from "./community-theme-preview-dialog";
import { CommunitySidebarContent } from "./community-sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";

const popularOptions: {
  timeRange: CommunityTimeRange;
  label: string;
}[] = [
    { timeRange: "all", label: "全部时间" },
    { timeRange: "monthly", label: "本月" },
    { timeRange: "weekly", label: "本周" },
  ];

const otherSortOptions: {
  sort: "newest" | "oldest";
  label: string;
}[] = [
    { sort: "newest", label: "最新" },
    { sort: "oldest", label: "最早" },
  ];

export function CommunityThemesContent({
  initialPage,
}: {
  initialPage?: CommunityThemesResponse;
}) {
  const [sort, setSort] = useQueryState(
    "sort",
    parseAsStringLiteral(COMMUNITY_SORTS).withDefault("popular")
  );
  const [filter, setFilter] = useQueryState(
    "filter",
    parseAsStringLiteral(COMMUNITY_FILTERS).withDefault("all")
  );
  const [tags, setTags] = useQueryState(
    "tags",
    parseAsArrayOf(parseAsString, ",").withDefault([])
  );
  const [timeRange, setTimeRange] = useQueryState(
    "t",
    parseAsStringLiteral(COMMUNITY_TIME_RANGES).withDefault("all")
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const [previewThemeId, setPreviewThemeId] = useState<string | null>(null);

  // 预览会临时改写全局编辑器状态；关闭/离开时必须恢复，否则用户的未保存改动被顶掉
  const previewSnapshotRef = useRef<{
    themeState: ThemeEditorState;
    historyLength: number;
  } | null>(null);

  const restorePreviewState = useCallback(() => {
    const snapshot = previewSnapshotRef.current;
    if (!snapshot) return;
    previewSnapshotRef.current = null;
    useEditorStore.setState((current) => ({
      themeState: snapshot.themeState,
      history: current.history.slice(0, snapshot.historyLength),
    }));
  }, []);

  useEffect(() => () => restorePreviewState(), [restorePreviewState]);

  const handlePreview = useCallback((theme: CommunityTheme) => {
    const current = useEditorStore.getState();
    if (!previewSnapshotRef.current) {
      previewSnapshotRef.current = {
        themeState: current.themeState,
        historyLength: current.history.length,
      };
    }
    current.setThemeState({ ...current.themeState, styles: theme.styles });
    setPreviewThemeId(theme.id);
  }, []);

  const handleFilterChange = useCallback(
    (newFilter: CommunityFilterOption) => {
      void setFilter(newFilter);
      setSheetOpen(false);
    },
    [setFilter]
  );

  const handleTagToggle = useCallback(
    (tag: string) => {
      void setTags((prev) => (prev.includes(tag) ? [] : [tag]));
    },
    [setTags]
  );

  // 首屏数据只对应默认查询（热门/全部/无标签）；切换筛选后不能复用，
  // 否则新查询键会拿旧列表当初始数据。
  const isDefaultQuery =
    sort === "popular" && filter === "all" && tags.length === 0 && timeRange === "all";
  const effectiveTimeRange = effectiveCommunityTimeRange(sort, timeRange);
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useCommunityThemes(
      sort,
      filter,
      tags,
      effectiveTimeRange,
      isDefaultQuery ? initialPage : undefined
    );

  const themes = data?.pages.flatMap((page) => page.themes) ?? [];
  const previewTheme = previewThemeId
    ? themes.find((t) => t.id === previewThemeId) ?? null
    : null;

  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: "200px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const hasActiveFilters = filter !== "all" || tags.length > 0;

  const sidebarProps = {
    filter,
    selectedTags: tags,
    onFilterChange: handleFilterChange,
    onTagToggle: handleTagToggle,
  };

  return (
    <div className="flex flex-1">
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 border-r-[length:var(--border-width)] lg:block">
        <div className="p-4">
          <Link href="/community" className="block">
            <h1 className="text-lg font-semibold tracking-tight">
              社区主题
            </h1>
            <p className="text-muted-foreground mt-1 text-xs">
              发现社区创作的主题
            </p>
          </Link>
        </div>

        <div className="p-4">
          <CommunitySidebarContent {...sidebarProps} />
        </div>
      </aside>

      {/* Main content */}
      <div className="min-w-0 flex-1">
        <div className="space-y-6 p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {/* Mobile filter button */}
              <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                      "gap-1.5 lg:hidden",
                      hasActiveFilters && "border-primary text-primary"
                    )}
                  >
                    <SlidersHorizontal className="size-3.5" />
                    筛选
                    {hasActiveFilters && (
                      <span className="bg-primary text-primary-foreground flex size-4 items-center justify-center rounded-md text-[10px] font-bold">
                        {(filter !== "all" ? 1 : 0) + tags.length}
                      </span>
                    )}
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 p-0">
                  <SheetHeader className="border-b-[length:var(--border-width)] px-6 py-4">
                    <SheetTitle>社区主题</SheetTitle>
                  </SheetHeader>
                  <div className="p-4">
                    <CommunitySidebarContent {...sidebarProps} />
                  </div>
                </SheetContent>
              </Sheet>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                  >
                    {sort === "popular"
                      ? `热门 / ${popularOptions.find((o) => o.timeRange === timeRange)?.label ?? "全部时间"}`
                      : otherSortOptions.find((o) => o.sort === sort)?.label ?? "最新"}
                    <ChevronDown className="size-3.5 opacity-50" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-44">
                  <DropdownMenuLabel>热门</DropdownMenuLabel>
                  {popularOptions.map((option) => {
                    const isActive =
                      sort === "popular" && timeRange === option.timeRange;
                    return (
                      <DropdownMenuItem
                        key={option.timeRange}
                        onClick={() => {
                          void setSort("popular");
                          void setTimeRange(option.timeRange);
                        }}
                        className="cursor-pointer justify-between"
                      >
                        {option.label}
                        {isActive && <Check className="size-3.5" />}
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuSeparator />
                  {otherSortOptions.map((option) => {
                    const isActive = sort === option.sort;
                    return (
                      <DropdownMenuItem
                        key={option.sort}
                        onClick={() => {
                          void setSort(option.sort);
                        }}
                        className="cursor-pointer justify-between"
                      >
                        {option.label}
                        {isActive && <Check className="size-3.5" />}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground gap-1.5 text-xs"
                >
                  <Info className="size-3.5" />
                  <span className="hidden sm:inline">如何发布</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-0">
                <div className="p-4">
                  <p className="text-sm font-medium">发布你的主题</p>
                  <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                    保存主题后，点击编辑器里的「
                    <span className="text-foreground font-medium">
                      发布
                    </span>{" "}
                    按钮即可分享。
                  </p>
                </div>
                <Separator />
                <div className="p-4">
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    你也可以在{" "}
                    <Link
                      href="/settings/themes"
                      className="text-foreground font-medium underline underline-offset-2"
                    >
                      设置
                    </Link>
                    页管理所有已保存的主题。
                  </p>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {isLoading ? (
            <div className="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="space-y-0 overflow-hidden rounded-xl border-[length:var(--border-width)]"
                >
                  <Skeleton className="h-36 rounded-none" />
                  <div className="space-y-2 p-3">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : themes.length === 0 ? (
            <div className="py-24 text-center">
              <div className="bg-muted mx-auto mb-4 flex size-16 items-center justify-center rounded-xl">
                <Flame className="text-muted-foreground size-8" />
              </div>
              <h3 className="mb-2 text-lg font-semibold">
                {filter === "mine"
                  ? "还没有发布的主题"
                  : filter === "liked"
                    ? "还没有喜欢的主题"
                    : "还没有主题"}
              </h3>
              <p className="text-muted-foreground mx-auto max-w-sm">
                {filter === "mine"
                  ? "你还没有发布任何主题。在编辑器里保存主题，然后再发布。"
                  : filter === "liked"
                    ? "你还没有喜欢任何主题。浏览社区主题，把喜欢的收藏起来。"
                    : "成为第一个向社区发布主题的人！在编辑器里保存主题，然后在设置中发布。"}
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-5 gap-y-8 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
                {themes.map((theme) => (
                  <CommunityThemeCard key={theme.id} theme={theme} onPreview={handlePreview} />
                ))}
              </div>

              <div ref={sentinelRef} className="flex justify-center pt-4">
                {isFetchingNextPage && (
                  <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <CommunityThemePreviewDialog
        theme={previewTheme}
        themes={themes}
        open={!!previewThemeId}
        onOpenChange={(open) => {
          if (!open) {
            restorePreviewState();
            setPreviewThemeId(null);
          }
        }}
        onNavigate={handlePreview}
      />
    </div>
  );
}
