import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createTheme, updateTheme, deleteTheme, forkTheme } from "@/actions/themes";
import { themeKeys } from "./use-themes-data";
import { ThemeStyles, Theme } from "@/types/theme";
import { toast } from "@/components/ui/use-toast";
import { useThemePresetStore } from "@/store/theme-preset-store";
import posthog from "posthog-js";
import { useRouter } from "next/navigation";
import { useGetProDialogStore } from "@/store/get-pro-dialog-store";
import { MAX_FREE_THEMES } from "@/lib/constants";
import { summarizeThemeContrast } from "@/utils/contrast-check";
import { ErrorCode } from "@/types/errors";

/** 保存成功后按站点契约提示对比度：只提示，不阻断（与发布路径口径一致） */
function notifyContrast(styles: ThemeStyles | undefined) {
  if (!styles) return;
  const { fails, warns } = summarizeThemeContrast(styles);
  if (fails.length === 0 && warns.length === 0) return;
  toast({
    title: fails.length > 0 ? "已保存，但有对比度问题" : "已保存，对比度接近下限",
    description: [...fails, ...warns].slice(0, 3).join("；"),
  });
}

/** 操作名 → 中文。用于失败 toast 的标题。 */
const OPERATION_LABELS: Record<string, string> = {
  create: "创建",
  update: "更新",
  delete: "删除",
  fork: "复制",
};

/**
 * 把 ActionResult 的错误码带进 Error。
 *
 * 去重必须按错误码判断，不能按错误文案：文案一改（例如本地化），
 * `message.includes("limit")` 就会漏判并弹出重复 toast。
 */
function withErrorCode(error: Error, code: string): Error {
  return Object.assign(error, { code });
}

function isThemeLimitError(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === ErrorCode.THEME_LIMIT_REACHED;
}

function handleMutationError(error: Error, operation: string) {
  console.error(`Theme ${operation} error:`, error);

  const errorName = error.name;

  if (errorName !== "UnauthorizedError" && errorName !== "ValidationError") {
    try {
      posthog.capture("theme_mutation_error", {
        operation,
        error: error.message,
        errorName,
      });
    } catch (posthogError) {
      console.error("记录到 PostHog 失败：", posthogError);
    }
  }

  const getErrorMessage = (error: Error) => {
    switch (error.name) {
      case "UnauthorizedError":
        return "请先登录再继续。";
      case "ValidationError":
        return error.message || "输入无效。";
      case "ThemeNotFoundError":
        return "未找到主题。";
      default:
        return "发生意外错误，请重试。";
    }
  };

  toast({
    title: `${OPERATION_LABELS[operation] ?? operation}失败`,
    description: getErrorMessage(error),
    variant: "destructive",
  });

  return error;
}

export function useCreateTheme() {
  const queryClient = useQueryClient();
  const { registerPreset } = useThemePresetStore();
  const { openGetProDialog } = useGetProDialogStore();

  return useMutation({
    mutationFn: async (data: { name: string; styles: ThemeStyles }) => {
      const result = await createTheme(data);

      // Handle theme limit error explicitly (returns ActionResult, not thrown)
      if (!result.success) {
        if (result.error.code === ErrorCode.THEME_LIMIT_REACHED) {
          toast({
            title: "已达主题数量上限",
            description: `已达免费版主题数量上限（${MAX_FREE_THEMES} 套）。专业版开放后会在这里说明。`,
            variant: "destructive",
          });
          openGetProDialog();
        }
        // Throw to trigger onError for other error handling
        throw withErrorCode(new Error(result.error.message), result.error.code);
      }

      return result.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(themeKeys.lists(), (old: Theme[] | undefined) => {
        return old ? [...old, data] : [data];
      });

      registerPreset(data.id, {
        label: data.name,
        source: "SAVED",
        createdAt: data.createdAt.toISOString(),
        styles: data.styles,
      });

      toast({
        title: "主题已创建",
        description: `「${data.name}」已创建。`,
      });
      notifyContrast(data.styles);
    },
    onError: (error) => {
      // Theme limit errors are already handled in mutationFn, skip duplicate toast
      if (isThemeLimitError(error)) {
        return;
      }
      handleMutationError(error as Error, "create");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
    },
  });
}

export function useForkTheme() {
  const queryClient = useQueryClient();
  const { registerPreset } = useThemePresetStore();
  const { openGetProDialog } = useGetProDialogStore();
  const router = useRouter();

  return useMutation({
    mutationFn: async (themeId: string) => {
      const result = await forkTheme(themeId);
      if (!result.success) {
        if (result.error.code === ErrorCode.THEME_LIMIT_REACHED) {
          toast({
            title: "已达主题数量上限",
            description: `已达免费版主题数量上限（${MAX_FREE_THEMES} 套）。专业版开放后会在这里说明。`,
            variant: "destructive",
          });
          openGetProDialog();
        }
        throw withErrorCode(new Error(result.error.message), result.error.code);
      }
      return result.data;
    },
    onSuccess: (data) => {
      registerPreset(data.id, {
        label: data.name,
        source: "SAVED",
        createdAt: data.createdAt.toISOString(),
        styles: data.styles,
      });
      toast({
        title: "已创建主题副本",
        description: `"${data.name}" 已保存为你自己的主题。`,
      });
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
      router.push(`/editor/theme/${data.id}`);
    },
    onError: (error) => {
      // 上限提示已在 mutationFn 里给出，避免重复弹两次
      if (isThemeLimitError(error)) return;
      handleMutationError(error as Error, "fork");
    },
  });
}

export function useUpdateTheme() {
  const queryClient = useQueryClient();
  const { updatePreset } = useThemePresetStore();

  return useMutation({
    mutationFn: (data: { id: string; name?: string; styles?: ThemeStyles }) => updateTheme(data),
    onMutate: async (updatedTheme) => {
      await queryClient.cancelQueries({ queryKey: themeKeys.lists() });
      await queryClient.cancelQueries({ queryKey: themeKeys.detail(updatedTheme.id) });

      const previousThemes = queryClient.getQueryData(themeKeys.lists());
      const previousTheme = queryClient.getQueryData(themeKeys.detail(updatedTheme.id));

      queryClient.setQueryData(themeKeys.lists(), (old: Theme[] | undefined) => {
        if (!old) return [];
        return old.map((theme) =>
          theme.id === updatedTheme.id
            ? {
                ...theme,
                ...(updatedTheme.name && { name: updatedTheme.name }),
                ...(updatedTheme.styles && { styles: updatedTheme.styles }),
                updatedAt: new Date(),
              }
            : theme
        );
      });

      return { previousThemes, previousTheme };
    },
    onSuccess: (data) => {
      queryClient.setQueryData(themeKeys.detail(data.id), data);
      queryClient.setQueryData(themeKeys.lists(), (old: Theme[] | undefined) => {
        if (!old) return [data];
        return old.map((theme) => (theme.id === data.id ? data : theme));
      });

      updatePreset(data.id, {
        label: data.name,
        source: "SAVED",
        createdAt: data.createdAt.toISOString(),
        styles: data.styles,
      });

      toast({
        title: "主题已更新",
        description: `"${data.name}" has been updated successfully.`,
      });
      notifyContrast(data.styles);
    },
    onError: (error, variables, context) => {
      if (context?.previousThemes) {
        queryClient.setQueryData(themeKeys.lists(), context.previousThemes);
      }
      if (context?.previousTheme) {
        queryClient.setQueryData(themeKeys.detail(variables.id), context.previousTheme);
      }
      handleMutationError(error as Error, "update");
    },
    onSettled: (_data, _error, variables) => {
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: themeKeys.detail(variables.id) });
    },
  });
}

export function useDeleteTheme() {
  const queryClient = useQueryClient();
  const { unregisterPreset } = useThemePresetStore();
  const router = useRouter();

  return useMutation({
    mutationFn: (themeId: string) => deleteTheme(themeId),
    onMutate: async (themeId) => {
      await queryClient.cancelQueries({ queryKey: themeKeys.lists() });
      const previousThemes = queryClient.getQueryData(themeKeys.lists());

      queryClient.setQueryData(themeKeys.lists(), (old: Theme[] | undefined) => {
        return old ? old.filter((theme) => theme.id !== themeId) : [];
      });

      return { previousThemes, themeId };
    },
    onSuccess: (data, themeId) => {
      unregisterPreset(themeId);
      queryClient.removeQueries({ queryKey: themeKeys.detail(themeId) });

      toast({
        title: "主题已删除",
        description: `"${data.name}" has been deleted successfully.`,
      });
      router.refresh();
    },
    onError: (error, _themeId, context) => {
      if (context?.previousThemes) {
        queryClient.setQueryData(themeKeys.lists(), context.previousThemes);
      }
      handleMutationError(error as Error, "delete");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: themeKeys.lists() });
    },
  });
}
