"use client";

import Message from "@/components/editor/ai/message";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { ChatMessage } from "@/types/ai";
import { ThemeStyles } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";
import { useEffect, useRef } from "react";

export function AIChatDemo({
  disabled = true,
  className,
}: {
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;

    // Always block tabbing: set tabIndex="-1" on all focusable children
    const focusables = ref.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    focusables.forEach((el) => {
      (el as HTMLElement).setAttribute("tabindex", "-1");
      // Only set disabled if supported and disabled is true
      if (disabled && "disabled" in el) (el as HTMLButtonElement).disabled = true;
      if (!disabled && "disabled" in el) (el as HTMLButtonElement).disabled = false;
    });
  }, [disabled]);

  return (
    <div
      className={cn(
        "bg-transparent flex h-full w-full min-w-[350px] origin-top-left flex-col overflow-hidden"
      )}
      aria-hidden="true"
      tabIndex={-1}
    >
      {/* Scrollable parent */}
      <ScrollArea className="flex-1">
        {/* Non-interactive chat content */}
        <div
          ref={ref}
          className={cn(
            "flex flex-col gap-6 p-6 select-none",
            disabled ? "pointer-events-none" : "",
            className
          )}
          aria-hidden="true"
          tabIndex={-1}
        >
          {CHAT_PLACEHOLDER_MESSAGES.map((msg) => (
            <Message
              key={msg.id}
              isGeneratingTheme={false}
              isLastMessageStreaming={false}
              message={msg}
              onRetry={() => {}}
              isEditing={false}
              onEdit={() => {}}
              onEditSubmit={() => {}}
              onEditCancel={() => {}}
            />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

const CHAT_PLACEHOLDER_MESSAGES: ChatMessage[] = [
  {
    id: "1",
    role: "user",
    parts: [
      {
        type: "text",
        text: "能根据这张图片生成一套主题吗？",
      },
    ],
    metadata: {
      promptData: {
        content: "根据这张图片生成一套主题。",
        mentions: [],
        images: [
          {
            url: "/opengraph-image",
          },
        ],
      },
    },
  },
  {
    id: "2",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "已经根据你的图片生成了「午夜绽放」主题：深紫配深蓝，整体安静、现代。",
      },
    ],
    metadata: {
      themeStyles: defaultPresets["midnight-bloom"]!.styles as ThemeStyles,
    },
  },
  {
    id: "3",
    role: "user",
    parts: [
      {
        type: "text",
        text: "能生成一套致敬 @Twitter 的主题吗？",
      },
    ],
  },
  {
    id: "4",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "好了，Twitter 风格主题完成了：明亮的蓝色配干净的对比，社交感很强。",
      },
    ],
    metadata: {
      themeStyles: defaultPresets["sky-blue"]!.styles as ThemeStyles,
    },
  },
  {
    id: "5",
    role: "user",
    parts: [
      {
        type: "text",
        text: "那 @Supabase 呢？",
      },
    ],
  },
  {
    id: "6",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "Supabase 主题也生成好了：清爽的绿色配深色背景，开发者友好。",
      },
    ],
    metadata: {
      themeStyles: defaultPresets["lime-mint"]!.styles as ThemeStyles,
    },
  },
];
