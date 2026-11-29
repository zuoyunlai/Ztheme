import { AIPromptData, ChatMessage } from "@/types/ai";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { idbStorage } from "./idb-storage";

interface AIChatStore {
  messages: ChatMessage[];
  setMessages: (messages: ChatMessage[]) => void;

  /**
   * /ai 首页点「开始生成」后要跳到编辑器：两个路由各自挂 ChatProvider，
   * 直接发送会在跳转时被 useChat 的卸载清理中断。把提示暂存到这里，
   * 由编辑器一侧的 Provider 挂载后自行发起。
   */
  pendingPrompt: AIPromptData | null;
  setPendingPrompt: (prompt: AIPromptData | null) => void;

  // Hook into zustand hydration lifecycle
  hasHydrated: boolean;
  _setHasHydrated: () => void;
}

export const useAIChatStore = create<AIChatStore>()(
  persist(
    (set) => ({
      messages: [],
      setMessages: (messages: ChatMessage[]) => {
        set({ messages });
      },
      pendingPrompt: null,
      setPendingPrompt: (pendingPrompt: AIPromptData | null) => {
        set({ pendingPrompt });
      },
      hasHydrated: false,
      _setHasHydrated: () => {
        set({ hasHydrated: true });
      },
    }),
    {
      version: 2,
      name: "ai-chat-storage",
      storage: createJSONStorage(() => idbStorage),
      partialize: (state) => ({ messages: state.messages }),
      migrate: (persistedState, fromVersion) => {
        if (!persistedState || typeof persistedState !== "object") {
          return { messages: [] };
        }

        if (fromVersion === 2) {
          const current = persistedState as AIChatStore;
          return { messages: Array.isArray(current.messages) ? current.messages : [] };
        }
      },
      onRehydrateStorage: () => (state) => {
        state?._setHasHydrated?.();
      },
    }
  )
);
