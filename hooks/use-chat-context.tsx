"use client";

import { SUBSCRIPTION_STATUS_QUERY_KEY } from "@/hooks/use-subscription";
import { toast } from "@/hooks/use-toast";
import { useAIChatStore } from "@/store/ai-chat-store";
import { ChatMessage } from "@/types/ai";
import { applyGeneratedTheme } from "@/hooks/use-apply-generated-theme";
import { trimMessagesToRequestBudget } from "@/utils/ai/messages";
import { useGetProDialogStore } from "@/store/get-pro-dialog-store";

import { parseAiSdkTransportError } from "@/lib/ai/parse-ai-sdk-transport-error";
import { useChat } from "@ai-sdk/react";
import { useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport } from "ai";
import posthog from "posthog-js";
import { createContext, useContext, useEffect, useRef } from "react";

interface ChatContext extends ReturnType<typeof useChat<ChatMessage>> {
  startNewChat: () => void;
  resetMessagesUpToIndex: (index: number) => void;
}

const ChatContext = createContext<ChatContext | null>(null);

export function ChatProvider({
  children,
  autoStartPendingPrompt = false,
}: {
  children: React.ReactNode;
  /** 编辑器一侧为 true：消费 /ai 首页跳转前暂存的提示 */
  autoStartPendingPrompt?: boolean;
}) {
  const queryClient = useQueryClient();
  const storedMessages = useAIChatStore((s) => s.messages);
  const setStoredMessages = useAIChatStore((s) => s.setMessages);

  const hasStoreHydrated = useAIChatStore((s) => s.hasHydrated);
  const hasInitializedRef = useRef(false);

  const chat = useChat<ChatMessage>({
    transport: new DefaultChatTransport({
      api: "/api/generate-theme",
      prepareSendMessagesRequest: ({ id, messages, trigger, messageId, body }) => ({
        body: {
          id,
          trigger,
          messageId,
          ...body,
          messages: trimMessagesToRequestBudget(messages),
        },
      }),
    }),
    onError: (error) => {
      const defaultMessage = "主题生成失败，请重试。";
      const normalizedError = parseAiSdkTransportError(error, defaultMessage);

      if (normalizedError.code === "SUBSCRIPTION_REQUIRED") {
        // 免费额度用尽、积分也不足：弹出购买引导，并让额度展示尽快刷新。
        useGetProDialogStore.getState().openGetProDialog();
        void queryClient.invalidateQueries({ queryKey: [SUBSCRIPTION_STATUS_QUERY_KEY] });
      }

      toast({
        title: "发生错误",
        description: normalizedError.message,
        variant: "destructive",
      });
    },
    onData: (dataPart) => {
      const { type, data } = dataPart;
      if (type === "data-generated-theme-styles") {
        if (data.status === "ready") {
          // M0 最小仪表：AI 成功生成一套主题（不是请求/提示词），用于观察免费→付费转化。
          // 只记计数与来源类型，不发送提示词或生成结果。
          try {
            posthog.capture("AI_THEME_GENERATED", { editorType: "theme" });
          } catch (error) {
            console.error("记录 AI 生成事件失败：", error);
          }
          applyGeneratedTheme(data.themeStyles);
        }
      }
    },
    onFinish: () => {
      void queryClient.invalidateQueries({ queryKey: [SUBSCRIPTION_STATUS_QUERY_KEY] });
    },
  });

  const startNewChat = () => {
    void chat.stop();
    chat.setMessages([]);
  };

  const resetMessagesUpToIndex = (index: number) => {
    const newMessages = chat.messages.slice(0, index);
    chat.setMessages(newMessages);
  };

  useEffect(() => {
    if (!hasInitializedRef.current) return;

    // Only update the stored messages when the chat is not currently processing a request
    if (chat.status === "ready" || chat.status === "error") {
      console.log("----- ✅ Updating Stored Messages -----");
      setStoredMessages(chat.messages);
    }
  }, [chat.status, chat.messages, setStoredMessages]);

  useEffect(() => {
    if (!hasStoreHydrated || hasInitializedRef.current) return;

    if (storedMessages.length > 0) {
      console.log("----- ☑️ Populating Chat with Stored Messages -----");
      chat.setMessages(storedMessages);
    }

    hasInitializedRef.current = true;
  }, [hasStoreHydrated, storedMessages, chat]);

  useEffect(() => {
    if (!autoStartPendingPrompt || !hasStoreHydrated) return;

    const pending = useAIChatStore.getState().pendingPrompt;
    if (!pending) return;
    useAIChatStore.getState().setPendingPrompt(null);

    // 新会话从空历史开始，别把上一轮对话带进这次生成
    chat.setMessages([]);
    void chat.sendMessage({
      text: pending.content,
      metadata: { promptData: pending },
    });
  }, [autoStartPendingPrompt, hasStoreHydrated, chat]);

  return (
    <ChatContext.Provider value={{ ...chat, startNewChat, resetMessagesUpToIndex }}>
      {children}
    </ChatContext.Provider>
  );
}

/**
 * 可选读取聊天上下文。
 *
 * 主题详情页也要挂 DialogActionsProvider（保存 / 分享 / 代码面板），而它内部
 * 会调用 useAIThemeGenerationCore。那个页面没有聊天面板，也没有 ChatProvider，
 * 用强制版本会整页 500，所以这里提供一个不抛错的形式给「只关心是否在生成」的
 * 调用方使用。
 */
export function useChatContextOptional() {
  return useContext(ChatContext);
}

export function useChatContext() {
  const ctx = useChatContextOptional();
  if (!ctx) {
    throw new Error("useChatContext must be used within an ChatProvider");
  }
  return ctx;
}
