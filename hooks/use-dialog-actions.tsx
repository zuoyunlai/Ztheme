import { CodePanelDialog } from "@/components/editor/code-panel-dialog";
import CssImportDialog from "@/components/editor/css-import-dialog";
import { ShareDialog } from "@/components/editor/share-dialog";
import { ThemeSaveDialog } from "@/components/editor/theme-save-dialog";
import { toast } from "@/components/ui/use-toast";
import { useCreateTheme, useUpdateTheme } from "@/hooks/themes";
import { useAIThemeGenerationCore } from "@/hooks/use-ai-theme-generation-core";
import { usePostLoginAction } from "@/hooks/use-post-login-action";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/store/auth-store";
import { useEditorStore } from "@/store/editor-store";
import { useThemePresetStore } from "@/store/theme-preset-store";
import { useBrandStore } from "@/store/brand-store";
import { parseCssInput } from "@/utils/parse-css-input";
import { mergeImportedColors, sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { usePostHog } from "posthog-js/react";
import { createContext, ReactNode, useContext, useState } from "react";

type PendingAction = "share" | "v0" | null;

// Get contextual copy for the save dialog based on the pending action
function getSaveDialogCopy(pendingAction: PendingAction) {
  switch (pendingAction) {
    case "share":
      return {
        title: "保存后分享",
        description: "先保存主题，才能分享给他人。",
        ctaLabel: "保存并分享",
      };
    case "v0":
      return {
        title: "保存后在 v0 中打开",
        description: "先保存主题，才能在 v0 中打开。",
        ctaLabel: "保存并在 v0 中打开",
      };
    default:
      return {};
  }
}

interface DialogActionsContextType {
  // Dialog states
  cssImportOpen: boolean;
  codePanelOpen: boolean;
  saveDialogOpen: boolean;
  shareDialogOpen: boolean;
  shareUrl: string;
  dialogKey: number;
  isCreatingTheme: boolean;
  isUpdatingTheme: boolean;
  isGeneratingTheme: boolean;
  pendingAction: PendingAction;
  existingThemeName: string | undefined;

  // Dialog actions
  setCssImportOpen: (open: boolean) => void;
  setCodePanelOpen: (open: boolean) => void;
  setSaveDialogOpen: (open: boolean) => void;
  /** AI 建议的主题名（保存对话框预填）；用掉即清空 */
  suggestedThemeName: string | null;
  setShareDialogOpen: (open: boolean) => void;

  // Handler functions
  handleCssImport: (css: string) => void;
  handleSaveClick: (options?: { shareAfterSave?: boolean; openInV0AfterSave?: boolean }) => void;
  handleShareClick: (id?: string) => Promise<void>;
  handleOpenInV0: (id?: string, name?: string) => void;
  saveTheme: (themeName: string) => Promise<void>;
  handleUpdateExisting: () => Promise<void>;
}

function useDialogActionsStore(): DialogActionsContextType {
  const [cssImportOpen, setCssImportOpen] = useState(false);
  const [codePanelOpen, setCodePanelOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [dialogKey, _setDialogKey] = useState(0);

  const {
    themeState,
    setThemeState,
    applyThemePreset,
    hasThemeChangedFromCheckpoint,
    hasUnsavedChanges,
    suggestedThemeName,
    setSuggestedThemeName,
  } = useEditorStore();
  const { getPreset } = useThemePresetStore();
  const { data: session } = authClient.useSession();
  const { openAuthDialog } = useAuthStore();
  const createThemeMutation = useCreateTheme();
  const updateThemeMutation = useUpdateTheme();
  const { isGeneratingTheme } = useAIThemeGenerationCore();
  const posthog = usePostHog();

  const currentPreset = themeState?.preset ? getPreset(themeState.preset) : undefined;
  const isOnSavedPreset = !!currentPreset && currentPreset.source === "SAVED" && hasUnsavedChanges();
  const existingThemeName = isOnSavedPreset ? currentPreset.label : undefined;

  usePostLoginAction("SAVE_THEME", () => {
    setSaveDialogOpen(true);
  });

  usePostLoginAction("SAVE_THEME_FOR_SHARE", () => {
    setSaveDialogOpen(true);
    setPendingAction("share");
  });

  usePostLoginAction("SAVE_THEME_FOR_V0", () => {
    setSaveDialogOpen(true);
    setPendingAction("v0");
  });

  const handleCssImport = (css: string) => {
    const { lightColors, darkColors } = parseCssInput(css);
    const brandId = useBrandStore.getState().activeBrand;
    const baseStyles = themeState.styles;
    // 正在编辑品牌时导入落进该品牌，而不是偷偷改默认集
    const merged = mergeImportedColors(baseStyles, lightColors, darkColors, brandId);
    const { styles, dropped } = sanitizeThemeStyles(merged, baseStyles);

    setThemeState({
      ...themeState,
      styles,
    });

    toast({
      title: dropped.length > 0 ? "CSS 已导入（部分颜色无效）" : "CSS 已导入",
      description:
        dropped.length > 0
          ? dropped.length + " 个非法色值已回退为原值，不会写进主题"
          : "自定义 CSS 导入成功",
    });
  };

  const handleSaveClick = (options?: { shareAfterSave?: boolean; openInV0AfterSave?: boolean }) => {
    if (!session) {
      let action: "SAVE_THEME" | "SAVE_THEME_FOR_SHARE" | "SAVE_THEME_FOR_V0" = "SAVE_THEME";
      if (options?.shareAfterSave) action = "SAVE_THEME_FOR_SHARE";
      if (options?.openInV0AfterSave) action = "SAVE_THEME_FOR_V0";
      openAuthDialog("signin", action);
      return;
    }

    setSaveDialogOpen(true);
    if (options?.shareAfterSave) {
      setPendingAction("share");
    }
    if (options?.openInV0AfterSave) {
      setPendingAction("v0");
    }
  };

  const saveTheme = async (themeName: string) => {
    const themeData = {
      name: themeName,
      styles: themeState.styles,
    };

    try {
      const theme = await createThemeMutation.mutateAsync(themeData);
      posthog.capture("CREATE_THEME", {
        theme_id: theme?.id,
        theme_name: theme?.name,
      });
      if (!theme) return;
      // 名字已经被采纳（或用户改过），建议名用掉就清空，避免下次保存又预填旧名字
      setSuggestedThemeName(null);
      applyThemePreset(theme?.id || themeState.preset || "default");
      if (pendingAction === "share") {
        handleShareClick(theme?.id);
        setPendingAction(null);
      } else if (pendingAction === "v0") {
        openInV0(theme?.id);
        setPendingAction(null);
      }
      setTimeout(() => {
        setSaveDialogOpen(false);
      }, 50);
    } catch (error) {
      console.error("Save operation failed (error likely handled by hook):", error);
    }
  };

  const handleShareClick = async (id?: string) => {
    if (hasThemeChangedFromCheckpoint()) {
      handleSaveClick({ shareAfterSave: true });
      return;
    }

    const presetId = id ?? themeState.preset;
    const currentPreset = presetId ? getPreset(presetId) : undefined;

    if (!currentPreset) {
      setShareUrl(`${window.location.origin}/editor/theme`);
      setShareDialogOpen(true);
      return;
    }

    const isSavedPreset = !!currentPreset && currentPreset.source === "SAVED";

    posthog.capture("SHARE_THEME", {
      theme_id: id,
      theme_name: currentPreset?.label,
      is_saved: isSavedPreset,
    });

    const url = isSavedPreset
      ? `${window.location.origin}/themes/${id}`
      : `${window.location.origin}/editor/theme?theme=${id}`;

    setShareUrl(url);
    setShareDialogOpen(true);
  };

  // Internal helper to open v0 with a theme
  const openInV0 = (id?: string, name?: string) => {
    const presetId = id ?? themeState.preset;
    if (!presetId) return;

    const currentPreset = getPreset(presetId);
    // If an explicit ID is passed but not found in presets, treat as a saved/database theme
    const isSavedPreset = id ? true : !!currentPreset && currentPreset.source === "SAVED";
    const themeName = name || currentPreset?.label || presetId;

    posthog.capture("OPEN_IN_V0", {
      theme_id: presetId,
      theme_name: themeName,
      is_saved: isSavedPreset,
    });

    const themeUrl = isSavedPreset
      ? `${window.location.origin}/r/v0/${presetId}`
      : `${window.location.origin}/r/v0/${presetId}.json`;
    const title = `"${themeName}" from Ztheme`.slice(0, 32);
    const v0Url = `https://v0.dev/chat/api/open?url=${encodeURIComponent(themeUrl)}&title=${encodeURIComponent(title)}`;
    window.open(v0Url, "_blank", "noopener,noreferrer");
  };

  const handleOpenInV0 = (id?: string, name?: string) => {
    if (id) {
      openInV0(id, name);
      return;
    }

    if (hasThemeChangedFromCheckpoint()) {
      handleSaveClick({ openInV0AfterSave: true });
      return;
    }

    openInV0();
  };

  const handleUpdateExisting = async () => {
    if (!themeState.preset) return;
    try {
      const result = await updateThemeMutation.mutateAsync({
        id: themeState.preset,
        styles: themeState.styles,
      });
      if (result) {
        applyThemePreset(result.id || themeState.preset);
        setSaveDialogOpen(false);
      }
    } catch (error) {
      console.error("更新主题失败：", error);
    }
  };

  const value = {
    // Dialog states
    cssImportOpen,
    codePanelOpen,
    saveDialogOpen,
    suggestedThemeName,
    shareDialogOpen,
    shareUrl,
    dialogKey,
    isCreatingTheme: createThemeMutation.isPending,
    isUpdatingTheme: updateThemeMutation.isPending,
    isGeneratingTheme,
    pendingAction,
    existingThemeName,

    // Dialog actions
    setCssImportOpen,
    setCodePanelOpen,
    setSaveDialogOpen,
    setShareDialogOpen,

    // Handler functions
    handleCssImport,
    handleSaveClick,
    handleShareClick,
    handleOpenInV0,
    saveTheme,
    handleUpdateExisting,
  };

  return value;
}

export const DialogActionsContext = createContext<DialogActionsContextType | null>(null);

export function DialogActionsProvider({ children }: { children: ReactNode }) {
  const { themeState } = useEditorStore();
  const store = useDialogActionsStore();

  return (
    <DialogActionsContext value={store}>
      {children}

      {/* Global Dialogs */}
      <CssImportDialog
        open={store.cssImportOpen}
        onOpenChange={store.setCssImportOpen}
        onImport={store.handleCssImport}
      />
      <CodePanelDialog
        open={store.codePanelOpen}
        onOpenChange={store.setCodePanelOpen}
        themeEditorState={themeState}
      />
      <ThemeSaveDialog
        open={store.saveDialogOpen}
        onOpenChange={store.setSaveDialogOpen}
        onSave={store.saveTheme}
        isSaving={store.isCreatingTheme}
        // AI 生成后把建议名带进输入框；用户可改可清空
        initialThemeName={store.suggestedThemeName ?? ""}
        existingThemeName={store.existingThemeName}
        onUpdateExisting={store.handleUpdateExisting}
        isUpdating={store.isUpdatingTheme}
        {...getSaveDialogCopy(store.pendingAction)}
      />
      <ShareDialog
        open={store.shareDialogOpen}
        onOpenChange={store.setShareDialogOpen}
        url={store.shareUrl}
      />
    </DialogActionsContext>
  );
}

export function useDialogActions(): DialogActionsContextType {
  const context = useContext(DialogActionsContext);

  if (!context) {
    throw new Error("useDialogActions must be used within a DialogActionsProvider");
  }

  return context;
}
