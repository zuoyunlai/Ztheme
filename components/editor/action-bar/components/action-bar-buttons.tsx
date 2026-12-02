import { Separator } from "@/components/ui/separator";
import { useAIThemeGenerationCore } from "@/hooks/use-ai-theme-generation-core";
import { useMounted } from "@/hooks/use-mounted";
import { hasUnsavedChangesState, useEditorStore } from "@/store/editor-store";
import { useThemePresetStore } from "@/store/theme-preset-store";
import { useThemesData } from "@/hooks/themes";
import { CodeButton } from "./code-button";
import { ImportButton } from "./import-button";
import { MoreOptions } from "./more-options";
import { PublishButton } from "./publish-button";
import { ResetButton } from "./reset-button";
import { SaveButton } from "./save-button";
import { ShareButton } from "./share-button";
import { ThemeToggle } from "./theme-toggle";
import { UndoRedoButtons } from "./undo-redo-buttons";
import { useMemo } from "react";

interface ActionBarButtonsProps {
  onImportClick: () => void;
  onCodeClick: () => void;
  onSaveClick: () => void;
  onShareClick: (id?: string) => void;
  isSaving: boolean;
}

export function ActionBarButtons({
  onImportClick,
  onCodeClick,
  onSaveClick,
  onShareClick,
  isSaving,
}: ActionBarButtonsProps) {
  const themeState = useEditorStore((state) => state.themeState);
  const resetToCurrentPreset = useEditorStore((state) => state.resetToCurrentPreset);
  // R-09：订阅派生布尔值而不是方法引用——方法引用稳定，不会触发重渲染。
  // 判定实现仍只有一份：纯函数从 store 导出，这里直接复用。
  const hasUnsavedChanges = useEditorStore(hasUnsavedChangesState);
  // hasUnsavedChanges() 读持久化 store：服务端恒为 false、客户端可能为 true。
  // 直接把它接到 disabled 上会让 SSR 输出 disabled=""、客户端输出 enabled，
  // 触发 React 属性水合不匹配（且不会被修补）。挂载后再放开。
  const mounted = useMounted();
  const { isGeneratingTheme } = useAIThemeGenerationCore();
  const { getPreset } = useThemePresetStore();
  const { data: themes } = useThemesData();
  const currentPreset = themeState?.preset ? getPreset(themeState?.preset) : undefined;
  const isSavedPreset = !!currentPreset && currentPreset.source === "SAVED";

  const isPublished = useMemo(() => {
    if (!isSavedPreset || !themes || !themeState.preset) return false;
    const theme = themes.find((t) => t.id === themeState.preset);
    return theme?.isPublished ?? false;
  }, [isSavedPreset, themes, themeState.preset]);

  const handleReset = () => {
    resetToCurrentPreset();
  };

  return (
    <div className="flex items-center gap-1">
      <MoreOptions disabled={isGeneratingTheme} />
      <Separator orientation="vertical" className="mx-1 h-8" />
      <ThemeToggle />
      <Separator orientation="vertical" className="mx-1 h-8" />
      <UndoRedoButtons disabled={isGeneratingTheme} />
      <Separator orientation="vertical" className="mx-1 h-8" />
      <ResetButton
        onClick={handleReset}
        disabled={!mounted || !hasUnsavedChanges || isGeneratingTheme}
      />
      <div className="hidden items-center gap-1 md:flex">
        <ImportButton onClick={onImportClick} disabled={isGeneratingTheme} />
      </div>
      <Separator orientation="vertical" className="mx-1 h-8" />
      <ShareButton onClick={() => onShareClick(themeState.preset)} disabled={isGeneratingTheme} />
      {isSavedPreset && !hasUnsavedChanges ? (
        <PublishButton
          themeId={themeState.preset as string}
          isPublished={isPublished}
          disabled={isGeneratingTheme}
        />
      ) : (
        <SaveButton onClick={onSaveClick} isSaving={isSaving} disabled={isGeneratingTheme} />
      )}
      <CodeButton onClick={onCodeClick} disabled={isGeneratingTheme} />
    </div>
  );
}
