"use client";

import { useAIChatForm } from "@/hooks/use-ai-chat-form";
import { useAIEnhancePrompt } from "@/hooks/use-ai-enhance-prompt";
import { useGuards } from "@/hooks/use-guards";
import { usePostLoginAction } from "@/hooks/use-post-login-action";
import { useSubscription } from "@/hooks/use-subscription";
import { MAX_IMAGE_FILES } from "@/lib/constants";
import type { AIPromptData } from "@/types/ai";
import { readyImagePayloads } from "@/utils/ai/image-upload";

interface ThemeGenerationPayload {
  promptData: AIPromptData;
  options: {
    shouldClearLocalDraft?: boolean;
  };
}

interface UseAIChatComposerOptions {
  isGeneratingTheme: boolean;
  onThemeGeneration: (promptData: AIPromptData) => void | Promise<void>;
}

/**
 * AI 聊天输入框的共享状态与动作。
 *
 * 编辑器 AI 面板（ChatInput）与独立 /ai 页（AIChatForm）只有左右插槽不同，
 * 表单状态、守卫、润色、生成提交与登录后继续生成都在这里统一维护。
 */
export function useAIChatComposer({
  isGeneratingTheme,
  onThemeGeneration,
}: UseAIChatComposerOptions) {
  const {
    editorContentDraft,
    handleContentChange,
    promptData,
    isEmptyPrompt,
    clearLocalDraft,
    uploadedImages,
    fileInputRef,
    handleImagesUpload,
    handleImageRemove,
    clearUploadedImages,
    isSomeImageUploading,
    isUserDragging,
    isInitializing,
  } = useAIChatForm();

  const { checkValidSession, checkValidSubscription, checkValidAiFeature } = useGuards();
  const { subscriptionStatus } = useSubscription();
  const isPro = subscriptionStatus?.isSubscribed ?? false;
  // 润色有自己的一档额度（辅助功能各 1 次），不能用「生成还剩几次」判断
  const canEnhance = isPro || (subscriptionStatus?.byFeature?.["enhance-prompt"]?.remaining ?? 0) > 0;

  const { startEnhance, stopEnhance, enhancedPromptAsJsonContent, isEnhancingPrompt } =
    useAIEnhancePrompt();

  const handleEnhancePrompt = () => {
    if (!checkValidSession() || !checkValidAiFeature("enhance-prompt")) return;
    void startEnhance({ ...promptData, images: readyImagePayloads(uploadedImages) });
  };

  const generateTheme = async (payload: ThemeGenerationPayload) => {
    const { promptData: nextPromptData, options } = payload;
    if (options.shouldClearLocalDraft) {
      clearLocalDraft();
      clearUploadedImages();
    }
    void onThemeGeneration(nextPromptData);
  };

  const handleGenerate = () => {
    const nextPromptData: AIPromptData = {
      ...promptData,
      content: promptData?.content ?? "",
      mentions: promptData?.mentions ?? [],
      images: readyImagePayloads(uploadedImages),
    };

    if (isEmptyPrompt && (nextPromptData.images?.length ?? 0) === 0) return;

    const payload: ThemeGenerationPayload = {
      promptData: nextPromptData,
      options: { shouldClearLocalDraft: true },
    };

    if (!checkValidSession("signup", "AI_GENERATE_FROM_CHAT", payload)) return;
    if (!checkValidSubscription()) return;

    void generateTheme(payload);
  };

  usePostLoginAction<ThemeGenerationPayload>("AI_GENERATE_FROM_CHAT", (payload) => {
    if (!payload) return;
    void generateTheme(payload);
  });

  const canSubmit =
    !isGeneratingTheme &&
    !isEnhancingPrompt &&
    !isEmptyPrompt &&
    !isSomeImageUploading &&
    !isInitializing;

  const uploadDisabled =
    isGeneratingTheme ||
    isEnhancingPrompt ||
    isInitializing ||
    uploadedImages.some((img) => img.loading) ||
    uploadedImages.length >= MAX_IMAGE_FILES;

  return {
    editorContentDraft,
    handleContentChange,
    promptData,
    isEmptyPrompt,
    clearLocalDraft,
    clearUploadedImages,
    uploadedImages,
    fileInputRef,
    handleImagesUpload,
    handleImageRemove,
    isSomeImageUploading,
    isUserDragging,
    isInitializing,
    canEnhance,
    isEnhancingPrompt,
    enhancedPromptAsJsonContent,
    handleEnhancePrompt,
    stopEnhance,
    handleGenerate,
    canSubmit,
    uploadDisabled,
    showEnhanceButton: canEnhance && Boolean(promptData?.content),
  };
}

export type AIChatComposerState = ReturnType<typeof useAIChatComposer>;
