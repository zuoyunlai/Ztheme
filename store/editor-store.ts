import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ThemeEditorState } from "@/types/editor";
import { defaultThemeState } from "@/config/theme";
import { getPresetThemeStyles } from "@/utils/theme-preset-helper";
import { isDeepEqual } from "@/lib/utils";

const MAX_HISTORY_COUNT = 30;
const HISTORY_OVERRIDE_THRESHOLD_MS = 500; // 0.5 seconds

interface ThemeHistoryEntry {
  state: ThemeEditorState;
  timestamp: number;
}

interface EditorStore {
  themeState: ThemeEditorState;
  themeCheckpoint: ThemeEditorState | null;
  /** 只读预览的临时快照；与 themeCheckpoint 分离，预览不能改写“已保存基线”。 */
  previewSnapshot: ThemeEditorState | null;
  history: ThemeHistoryEntry[];
  future: ThemeHistoryEntry[];
  setThemeState: (state: ThemeEditorState) => void;
  applyThemePreset: (preset: string) => void;
  saveThemeCheckpoint: () => void;
  restoreThemeCheckpoint: () => void;
  /** 只读预览（主题详情页/审计页）：套用与还原都不写 history、不清 future */
  previewThemeStyles: (styles: ThemeEditorState["styles"]) => void;
  clearPreviewStyles: () => void;
  resetToCurrentPreset: () => void;
  hasThemeChangedFromCheckpoint: () => boolean;
  hasUnsavedChanges: () => boolean;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  /** 模型给的主题名建议，仅用于保存对话框预填；用户确认后清空 */
  suggestedThemeName: string | null;
  setSuggestedThemeName: (name: string | null) => void;
}

/**
 * R-09：派生状态判定导出为**纯函数**，store 内部与组件共用同一份实现。
 *
 * 为什么需要导出：`canUndo` / `canRedo` / `hasUnsavedChanges` 这些判定
 * 原本是 store 里的方法（`() => boolean`）。方法引用是稳定的，
 * `useEditorStore((state) => state.canUndo)` 拿到的永远是同一个函数，
 * **不会在 history/future 变化时触发重渲染**——于是点一次撤销之后，
 * 「重做」按钮不会重新启用（功能回归）。
 *
 * 改成组件订阅「派生布尔值」后，history/future 变化 → 布尔值变化 →
 * 组件重渲染。但判定逻辑不能因此复制到组件里——那就是「两处真相」，
 * 正是这个仓库一直在消除的分叉。纯函数导出让两边共用一份实现：
 * store 内部 `canUndo: () => canUndoState(get())`，
 * 组件 `useEditorStore(canUndoState)`。
 */
export const canUndoState = (state: EditorStore): boolean => state.history.length > 0;

export const canRedoState = (state: EditorStore): boolean => state.future.length > 0;

export const hasUnsavedChangesState = (state: EditorStore): boolean => {
  const presetThemeStyles = getPresetThemeStyles(state.themeState.preset ?? "default");
  const stylesChanged = !isDeepEqual(state.themeState.styles, presetThemeStyles);
  const hslChanged = !isDeepEqual(
    state.themeState.hslAdjustments,
    defaultThemeState.hslAdjustments
  );
  return stylesChanged || hslChanged;
};

export const hasThemeChangedFromCheckpointState = (state: EditorStore): boolean => {
  const checkpoint = state.themeCheckpoint;
  return !isDeepEqual(state.themeState, checkpoint);
};

export const useEditorStore = create<EditorStore>()(
  persist(
    (set, get) => ({
      themeState: defaultThemeState,
      themeCheckpoint: null,
      previewSnapshot: null,
      suggestedThemeName: null,
      setSuggestedThemeName: (name: string | null) => set({ suggestedThemeName: name }),
      history: [],
      future: [],
      setThemeState: (newState: ThemeEditorState) => {
        const oldThemeState = get().themeState;
        let currentHistory = get().history;
        let currentFuture = get().future;

        // Check if only currentMode changed
        const oldStateWithoutMode = { ...oldThemeState, currentMode: undefined };
        const newStateWithoutMode = { ...newState, currentMode: undefined };

        if (
          isDeepEqual(oldStateWithoutMode, newStateWithoutMode) &&
          oldThemeState.currentMode !== newState.currentMode
        ) {
          // Only currentMode changed
          // Just update themeState without affecting history or future
          set({ themeState: newState });
          return;
        }

        const currentTime = Date.now();

        // If other things changed, or if it's an actual identical state set (though less likely here)
        // Proceed with history logic
        const lastHistoryEntry =
          currentHistory.length > 0 ? currentHistory[currentHistory.length - 1] : null;

        if (
          !lastHistoryEntry ||
          currentTime - lastHistoryEntry.timestamp >= HISTORY_OVERRIDE_THRESHOLD_MS
        ) {
          // Add a new history entry
          currentHistory = [...currentHistory, { state: oldThemeState, timestamp: currentTime }];
          currentFuture = [];
        }

        if (currentHistory.length > MAX_HISTORY_COUNT) {
          currentHistory.shift(); // Remove the oldest entry
        }

        set({
          themeState: newState,
          history: currentHistory,
          future: currentFuture,
        });
      },
      applyThemePreset: (preset: string) => {
        const currentThemeState = get().themeState;
        const oldHistory = get().history;
        const currentTime = Date.now();

        const newStyles = getPresetThemeStyles(preset);
        const newThemeState: ThemeEditorState = {
          ...currentThemeState,
          preset,
          styles: newStyles,
          hslAdjustments: defaultThemeState.hslAdjustments,
        };

        const newHistoryEntry = { state: currentThemeState, timestamp: currentTime };
        const updatedHistory = [...oldHistory, newHistoryEntry];
        if (updatedHistory.length > MAX_HISTORY_COUNT) {
          updatedHistory.shift();
        }

        set({
          themeState: newThemeState,
          themeCheckpoint: newThemeState, // Applying a preset also updates the checkpoint
          // 切了预设，之前 AI 给的建议名就过期了，别让它继续预填保存框
          suggestedThemeName: null,
          history: updatedHistory,
          future: [],
        });
      },
      saveThemeCheckpoint: () => {
        set({ themeCheckpoint: get().themeState });
      },
      restoreThemeCheckpoint: () => {
        const checkpoint = get().themeCheckpoint;
        if (checkpoint) {
          const oldThemeState = get().themeState;
          const oldHistory = get().history;
          const currentTime = Date.now();

          const newHistoryEntry = { state: oldThemeState, timestamp: currentTime };
          const updatedHistory = [...oldHistory, newHistoryEntry];
          if (updatedHistory.length > MAX_HISTORY_COUNT) {
            updatedHistory.shift();
          }

          set({
            themeState: {
              ...checkpoint,
              currentMode: get().themeState.currentMode,
            },
            history: updatedHistory,
            future: [],
          });
        } else {
          console.warn("No theme checkpoint available to restore to.");
        }
      },
      previewThemeStyles: (styles) => {
        const { themeState, previewSnapshot } = get();
        if (themeState.styles === styles) return;
        // 只在第一次预览时快照；连续预览多套主题不应把中间态当基线。
        set({
          previewSnapshot: previewSnapshot ?? themeState,
          themeState: { ...themeState, styles },
        });
      },
      clearPreviewStyles: () => {
        const { previewSnapshot, themeState } = get();
        if (!previewSnapshot) return;
        // 还原预览前的样式，保留预览期间切换的明暗模式；不碰 themeCheckpoint。
        set({
          themeState: { ...previewSnapshot, currentMode: themeState.currentMode },
          previewSnapshot: null,
        });
      },
      hasThemeChangedFromCheckpoint: () => hasThemeChangedFromCheckpointState(get()),
      hasUnsavedChanges: () => hasUnsavedChangesState(get()),
      resetToCurrentPreset: () => {
        const currentThemeState = get().themeState;

        const presetThemeStyles = getPresetThemeStyles(currentThemeState.preset ?? "default");
        const newThemeState: ThemeEditorState = {
          ...currentThemeState,
          styles: presetThemeStyles,
          hslAdjustments: defaultThemeState.hslAdjustments,
        };

        set({
          themeState: newThemeState,
          themeCheckpoint: newThemeState,
          history: [],
          future: [],
        });
      },
      undo: () => {
        const history = get().history;
        if (history.length === 0) {
          return;
        }

        const currentThemeState = get().themeState;
        const future = get().future;

        const lastHistoryEntry = history[history.length - 1]!;
        const newHistory = history.slice(0, -1);

        const newFutureEntry = { state: currentThemeState, timestamp: Date.now() };
        const newFuture = [newFutureEntry, ...future];

        set({
          themeState: {
            ...lastHistoryEntry.state,
            currentMode: currentThemeState.currentMode,
          },
          history: newHistory,
          future: newFuture,
        });
      },
      redo: () => {
        const future = get().future;
        if (future.length === 0) {
          return;
        }
        const history = get().history;

        const firstFutureEntry = future[0]!;
        const newFuture = future.slice(1);

        const currentThemeState = get().themeState;

        const newHistoryEntry = { state: currentThemeState, timestamp: Date.now() };
        const updatedHistory = [...history, newHistoryEntry];
        if (updatedHistory.length > MAX_HISTORY_COUNT) {
          updatedHistory.shift();
        }

        set({
          themeState: {
            ...firstFutureEntry.state,
            currentMode: currentThemeState.currentMode,
          },
          history: updatedHistory,
          future: newFuture,
        });
      },
      canUndo: () => canUndoState(get()),
      canRedo: () => canRedoState(get()),
    }),
    {
      name: "editor-storage",
      /**
       * R-09：只把**当前主题状态**落盘，不落撤销栈。
       *
       * 改动前 persist 默认序列化整个 state——包括 history 与 future，
       * 最多 60 份完整的 ThemeEditorState 快照。于是每次改动都要同步写
       * 几十 KB JSON（主线程 I/O，拖色块时可见卡顿），还把撤销栈
       * 长期留在磁盘上，且逼近 localStorage 的 5MB 配额。
       *
       * history/future 是**会话内**的状态：刷新页面后重置是合理语义，
       * 磁盘上留着几十份历史快照没有价值。
       */
      partialize: (state) => ({
        themeState: state.themeState,
        themeCheckpoint: state.themeCheckpoint,
        suggestedThemeName: state.suggestedThemeName,
      }),
    }
  )
);
