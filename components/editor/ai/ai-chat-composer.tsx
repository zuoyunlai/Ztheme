"use client";

import { Button } from "@/components/ui/button";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import type { AIChatComposerState } from "@/hooks/use-ai-chat-composer";
import { cn } from "@/lib/utils";
import { ArrowUp, StopCircle } from "lucide-react";
import type { ReactNode } from "react";
import { AIChatFormBody } from "./ai-chat-form-body";
import { AlertBanner } from "./alert-banner";
import { EnhancePromptButton } from "./enhance-prompt-button";
import { ImageUploader } from "./image-uploader";

interface AIChatComposerProps {
  composer: AIChatComposerState;
  isGeneratingTheme: boolean;
  onCancelThemeGeneration: () => void;
  /** 左侧操作区：编辑器是「新对话」，/ai 页是主题预设选择。 */
  leading?: ReactNode;
  /** 表单上方额外横幅（编辑器生成中提示）。 */
  banner?: ReactNode;
  className?: string;
}

/** 编辑器与 /ai 页共用的 AI 聊天输入区布局。 */
export function AIChatComposer({
  composer,
  isGeneratingTheme,
  onCancelThemeGeneration,
  leading,
  banner,
  className,
}: AIChatComposerProps) {
  const {
    editorContentDraft,
    handleContentChange,
    uploadedImages,
    fileInputRef,
    handleImagesUpload,
    handleImageRemove,
    isUserDragging,
    isEnhancingPrompt,
    enhancedPromptAsJsonContent,
    handleEnhancePrompt,
    stopEnhance,
    handleGenerate,
    canSubmit,
    uploadDisabled,
    showEnhanceButton,
  } = composer;

  return (
    <div className={cn("@container/form relative transition-all contain-layout", className)}>
      {banner}
      <AlertBanner />
      <div className="bg-background relative isolate z-10 flex size-full min-h-[100px] flex-1 flex-col gap-2 overflow-hidden rounded-lg border-[length:var(--border-width)] p-2 shadow-xs">
        <AIChatFormBody
          isUserDragging={isUserDragging}
          disabled={isEnhancingPrompt}
          canSubmit={canSubmit}
          uploadedImages={uploadedImages}
          handleImagesUpload={handleImagesUpload}
          handleImageRemove={handleImageRemove}
          handleContentChange={handleContentChange}
          handleGenerate={handleGenerate}
          initialEditorContent={editorContentDraft ?? undefined}
          textareaKey={editorContentDraft ? "with-draft" : "no-draft"}
          externalEditorContent={enhancedPromptAsJsonContent}
          isStreamingContent={isEnhancingPrompt}
        />

        <div className="flex items-center justify-between gap-2">
          {leading ?? <div />}

          <div className="flex items-center gap-2">
            {showEnhanceButton ? (
              <EnhancePromptButton
                isEnhancing={isEnhancingPrompt}
                onStart={handleEnhancePrompt}
                onStop={stopEnhance}
                disabled={isGeneratingTheme || composer.isInitializing}
              />
            ) : null}

            <ImageUploader
              fileInputRef={fileInputRef}
              onImagesUpload={handleImagesUpload}
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadDisabled}
            />

            {isGeneratingTheme ? (
              <TooltipWrapper label="取消生成" asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={onCancelThemeGeneration}
                  className="flex items-center gap-1.5 shadow-none @max-[350px]/form:w-8"
                >
                  <StopCircle />
                  <span className="hidden @[350px]/form:inline-flex">停止</span>
                </Button>
              </TooltipWrapper>
            ) : (
              <TooltipWrapper label="发送消息" asChild>
                <Button
                  size="sm"
                  className="size-8 shadow-none"
                  onClick={handleGenerate}
                  disabled={!canSubmit}
                >
                  <ArrowUp />
                </Button>
              </TooltipWrapper>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
