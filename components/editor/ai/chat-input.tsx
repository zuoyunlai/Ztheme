"use client";

import { Loader } from "@/components/loader";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import { useAIChatComposer } from "@/hooks/use-ai-chat-composer";
import { useChatContext } from "@/hooks/use-chat-context";
import type { AIPromptData } from "@/types/ai";
import { Loader as LoaderIcon, Plus } from "lucide-react";
import { AIChatComposer } from "./ai-chat-composer";
import { BannerWrapper } from "./alert-banner";

interface ChatInputProps {
  onThemeGeneration: (promptData: AIPromptData) => Promise<void>;
  isGeneratingTheme: boolean;
  onCancelThemeGeneration: () => void;
}

export function ChatInput({
  onThemeGeneration,
  isGeneratingTheme,
  onCancelThemeGeneration,
}: ChatInputProps) {
  const { messages, startNewChat } = useChatContext();
  const composer = useAIChatComposer({ isGeneratingTheme, onThemeGeneration });

  const handleNewChat = () => {
    startNewChat();
    composer.clearLocalDraft();
    composer.clearUploadedImages();
  };

  return (
    <AIChatComposer
      composer={composer}
      isGeneratingTheme={isGeneratingTheme}
      onCancelThemeGeneration={onCancelThemeGeneration}
      banner={
        <BannerWrapper show={isGeneratingTheme}>
          <div className="flex size-full items-center gap-1.5">
            <LoaderIcon className="size-2.5 animate-spin" />
            <Loader variant="text-shimmer" text="生成中…" size="sm" />
          </div>
        </BannerWrapper>
      }
      leading={
        <TooltipWrapper label="新建对话" asChild>
          <Button
            variant="outline"
            size="sm"
            onClick={handleNewChat}
            disabled={
              isGeneratingTheme ||
              composer.isEnhancingPrompt ||
              composer.isInitializing ||
              messages.length === 0
            }
            className="flex items-center gap-1.5 shadow-none"
          >
            <Plus />
            <span>新对话</span>
          </Button>
        </TooltipWrapper>
      }
    />
  );
}
