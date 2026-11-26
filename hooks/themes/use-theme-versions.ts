"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { listThemeVersions, restoreThemeVersion } from "@/actions/theme-versions";
import { toast } from "@/components/ui/use-toast";
import { themeKeys } from "./use-themes-data";

/** 版本历史（只在对话框打开时请求）。 */
export function useThemeVersions(themeId: string, enabled = true) {
  return useQuery({
    queryKey: ["theme-versions", themeId],
    queryFn: async () => {
      const result = await listThemeVersions(themeId);
      if (!result.success) throw new Error(result.error.message);
      return result.data;
    },
    enabled: enabled && !!themeId,
    staleTime: 30_000,
  });
}

export function useRestoreThemeVersion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ themeId, version }: { themeId: string; version: number }) => {
      const result = await restoreThemeVersion(themeId, version);
      if (!result.success) throw new Error(result.error.message);
      return result.data;
    },
    onSuccess: (data, variables) => {
      toast({
        title: `已回滚到 v${variables.version}`,
        description: "回滚本身也记为新的一版，历史只增不改。",
      });
      queryClient.invalidateQueries({ queryKey: ["theme-versions", variables.themeId] });
      queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
    },
    onError: (error) => {
      toast({
        title: "回滚失败",
        description: (error as Error).message || "发生了一个意外错误。",
        variant: "destructive",
      });
    },
  });
}
