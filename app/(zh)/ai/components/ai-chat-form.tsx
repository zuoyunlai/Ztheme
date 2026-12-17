"use client";

import { AIChatComposer } from "@/components/editor/ai/ai-chat-composer";
import ThemePresetSelect from "@/components/editor/theme-preset-select";
import { useAIChatComposer } from "@/hooks/use-ai-chat-composer";
import type { AIPromptData } from "@/types/ai";

export function AIChatForm({
  onThemeGeneration,
  isGeneratingTheme,
  onCancelThemeGeneration,
}: {
  onThemeGeneration: (promptData: AIPromptData) => void;
  isGeneratingTheme: boolean;
  onCancelThemeGeneration: () => void;
}) {
  const composer = useAIChatComposer({ isGeneratingTheme, onThemeGeneration });

  return (
    <AIChatComposer
      composer={composer}
      isGeneratingTheme={isGeneratingTheme}
      onCancelThemeGeneration={onCancelThemeGeneration}
      leading={
        <div className="flex w-full max-w-64 items-center gap-2 overflow-hidden">
          <ThemePresetSelect
            disabled={isGeneratingTheme || composer.isEnhancingPrompt || composer.isInitializing}
            withCycleThemes={false}
            variant="outline"
            size="sm"
            className="shadow-none"
          />
        </div>
      }
    />
  );
}
