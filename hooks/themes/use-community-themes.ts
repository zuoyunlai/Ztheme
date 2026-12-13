import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  getCommunityThemes,
  getCommunityTagCounts,
  publishTheme,
  unpublishTheme,
  toggleLikeTheme,
  getMyPublishedThemeIds,
  updateCommunityThemeTags,
  updateCommunityAttribution,
} from "@/actions/community-themes";
import { toast } from "@/components/ui/use-toast";
import type {
  CommunityTheme,
  CommunitySortOption,
  CommunityFilterOption,
  CommunityTimeRange,
  CommunityThemesResponse,
} from "@/types/community";
import { themeKeys } from "./use-themes-data";
import { ErrorCode } from "@/types/errors";
import type { AttributionInput } from "@/utils/license-id";

export const communityKeys = {
  all: ["community-themes"] as const,
  list: (
    sort: CommunitySortOption,
    filter: CommunityFilterOption = "all",
    tags: string[] = [],
    timeRange: CommunityTimeRange = "all"
  ) =>
    [...communityKeys.all, "list", { sort, filter, tags, timeRange }] as const,
  myPublished: () => [...communityKeys.all, "my-published"] as const,
  tagCounts: () => [...communityKeys.all, "tag-counts"] as const,
};

export function useCommunityThemes(
  sort: CommunitySortOption,
  filter: CommunityFilterOption = "all",
  tags: string[] = [],
  timeRange: CommunityTimeRange = "all",
  initialPage?: CommunityThemesResponse
) {
  return useInfiniteQuery({
    queryKey: communityKeys.list(sort, filter, tags, timeRange),
    queryFn: async ({ pageParam }) => {
      return getCommunityThemes(
        sort,
        pageParam,
        undefined,
        filter,
        tags,
        timeRange
      );
    },
    initialPageParam: undefined as string | number | undefined,
    initialData: initialPage
      ? { pages: [initialPage], pageParams: [undefined] }
      : undefined,
    // 服务端刚取过数据：把时间戳设为当前，避免 hydration 后立刻重复请求。
    initialDataUpdatedAt: initialPage ? Date.now() : undefined,
    getNextPageParam: (lastPage: CommunityThemesResponse) => {
      return lastPage.nextCursor ?? undefined;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useCommunityTagCounts() {
  return useQuery({
    queryKey: communityKeys.tagCounts(),
    queryFn: getCommunityTagCounts,
    staleTime: 1000 * 60 * 15, // 15 minutes
  });
}

export function useMyPublishedThemeIds() {
  return useQuery({
    queryKey: communityKeys.myPublished(),
    queryFn: getMyPublishedThemeIds,
    staleTime: 1000 * 60 * 10, // 10 minutes
  });
}

export function useUpdateCommunityAttribution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      themeId,
      attribution,
    }: {
      themeId: string;
      attribution: AttributionInput;
    }) => {
      const result = await updateCommunityAttribution(themeId, attribution);
      if (!result.success) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: communityKeys.all });
      toast({ title: "来源与许可已更新" });
    },
  });
}

export function usePublishTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      themeId,
      tags = [],
      attribution,
    }: {
      themeId: string;
      tags?: string[];
      attribution?: AttributionInput;
    }) => {
      const result = await publishTheme(themeId, tags, attribution);
      if (!result.success) {
        if (result.error.code === ErrorCode.ALREADY_PUBLISHED) {
          toast({
            title: "已发布过",
            description: result.error.message,
          });
        }
        throw new Error(result.error.message);
      }
      return result.data;
    },
    onSuccess: (data) => {
      // 先失效缓存：带对比度提示时也不能跳过，否则界面会一直显示「未发布」
      void queryClient.invalidateQueries({ queryKey: communityKeys.all });
      void queryClient.invalidateQueries({ queryKey: communityKeys.myPublished() });
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });

      // 发布不被规则阻断，但把对比度提示摆出来（同一套阈值，与站点门禁一致）
      const notes = [...(data?.contrast?.fails ?? []), ...(data?.contrast?.warns ?? [])];
      if (notes.length) {
        toast({
          title: "主题已发布（有对比度提示）",
          description: notes.slice(0, 3).join("；") + (notes.length > 3 ? ` 等 ${notes.length} 条` : ""),
        });
        return;
      }
      toast({
        title: "主题已发布",
        description: "你的主题已在社区中展示。",
      });
    },
    onError: (error) => {
      if (
        (error as Error).message.includes("already published") ||
        (error as Error).message.includes("已发布过")
      ) {
        return;
      }
      toast({
        title: "发布主题失败",
        description:
          (error as Error).message || "发生了一个意外错误。",
        variant: "destructive",
      });
    },
  });
}

export function useUnpublishTheme() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (themeId: string) => unpublishTheme(themeId),
    onSuccess: () => {
      toast({
        title: "已取消发布",
        description: "你的主题已从社区移除。",
      });
      void queryClient.invalidateQueries({ queryKey: communityKeys.all });
      void queryClient.invalidateQueries({ queryKey: communityKeys.myPublished() });
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
    },
    onError: (error) => {
      toast({
        title: "取消发布失败",
        description:
          (error as Error).message || "发生了一个意外错误。",
        variant: "destructive",
      });
    },
  });
}

export function useToggleLike() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (communityThemeId: string) => {
      const result = await toggleLikeTheme(communityThemeId);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return { ...result.data, communityThemeId };
    },
    onMutate: async (communityThemeId: string) => {
      // Optimistic update across all community theme lists
      await queryClient.cancelQueries({ queryKey: communityKeys.all });

      const previousData = queryClient.getQueriesData({
        queryKey: communityKeys.all,
      });

      queryClient.setQueriesData(
        { queryKey: communityKeys.all },
        (old: unknown) => {
          if (!old || typeof old !== "object") return old;
          const data = old as {
            pages?: CommunityThemesResponse[];
            pageParams?: unknown[];
          };
          if (!data.pages) return old;
          return {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              themes: page.themes.map((theme: CommunityTheme) =>
                theme.id === communityThemeId
                  ? {
                      ...theme,
                      isLikedByMe: !theme.isLikedByMe,
                      likeCount: theme.isLikedByMe
                        ? theme.likeCount - 1
                        : theme.likeCount + 1,
                    }
                  : theme
              ),
            })),
          };
        }
      );

      return { previousData };
    },
    onError: (_error, _variables, context) => {
      // Rollback optimistic updates
      if (context?.previousData) {
        for (const [queryKey, data] of context.previousData) {
          queryClient.setQueryData(queryKey, data);
        }
      }
      toast({
        title: "更新喜欢状态失败",
        description: "发生了一个意外错误。",
        variant: "destructive",
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: communityKeys.all });
    },
  });
}

export function useUpdateCommunityThemeTags() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      themeId,
      tags,
    }: {
      themeId: string;
      tags: string[];
    }) => {
      const result = await updateCommunityThemeTags(themeId, tags);
      if (!result.success) {
        throw new Error(result.error.message);
      }
      return result.data;
    },
    onSuccess: () => {
      toast({
        title: "标签已更新",
        description: "你的主题标签已更新。",
      });
      void queryClient.invalidateQueries({ queryKey: communityKeys.all });
    },
    onError: (error) => {
      toast({
        title: "更新标签失败",
        description:
          (error as Error).message || "发生了一个意外错误。",
        variant: "destructive",
      });
    },
  });
}
