"use client";

import { createContext, useContext } from "react";

export type PendingAction = "share" | "v0" | null;

export interface DialogActionsContextType {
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

/**
 * 只放 Context 与读取 hook，不 import 任何对话框组件。
 *
 * 这样 code-panel（被 CodePanelDialog 引用）可以直接读 context，
 * 而不用反向 import 提供者，打断 use-dialog-actions、code-panel-dialog、
 * code-panel 之间的运行时循环。
 */
export const DialogActionsContext = createContext<DialogActionsContextType | null>(null);

export function useDialogActions(): DialogActionsContextType {
  const context = useContext(DialogActionsContext);

  if (!context) {
    throw new Error("useDialogActions must be used within a DialogActionsProvider");
  }

  return context;
}
