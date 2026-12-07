import { useChatContextOptional } from "@/hooks/use-chat-context";
import { AIPromptData } from "@/types/ai";

/**
 * AI 主题生成的最小接口。
 *
 * 不能强制要求 ChatProvider：DialogActionsProvider 在主题详情页也会挂载，
 * 而那个页面没有聊天面板。没有上下文时降级为「不生成、不在生成中」，
 * 编辑器里的行为保持不变。
 */
export function useAIThemeGenerationCore() {
  const ctx = useChatContextOptional();
  const isGeneratingTheme = ctx ? ctx.status === "submitted" || ctx.status === "streaming" : false;

  const generateThemeCore = async (promptData?: AIPromptData) => {
    if (!promptData) throw new Error("主题生成失败，请重试。");
    if (!ctx) throw new Error("当前页面没有 AI 对话，请在编辑器中继续。");

    void ctx.sendMessage({
      text: promptData.content,
      metadata: { promptData },
    });
  };

  return {
    generateThemeCore,
    isGeneratingTheme,
    cancelThemeGeneration: ctx?.stop ?? (() => {}),
  };
}
