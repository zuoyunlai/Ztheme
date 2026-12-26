import Logo from "@/assets/logo.svg";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useEditorStore } from "@/store/editor-store";
import { AIPromptData, type ChatMessage } from "@/types/ai";
import type { ThemeEditorPreviewProps, ThemeStyles } from "@/types/theme";
import { buildAIPromptRender } from "@/utils/ai/ai-prompt";
import { formatBasedOn } from "@/utils/ai/based-on";
import { formatContrastCaption } from "@/utils/ai/contrast-caption";
import { extractThemeJson } from "@/utils/ai/theme-json-from-text";
import { useMemo } from "react";
import ColorPreview from "../theme-preview/color-preview";
import { ChatImagePreview } from "./chat-image-preview";
import { ChatThemePreview } from "./chat-theme-preview";
import { ShortlistFeedback } from "./shortlist-feedback";
import { LoadingLogo } from "./loading-logo";
import { MessageActions } from "./message-actions";
import { MessageEditForm } from "./message-edit-form";
import { StreamText } from "./stream-text";

type MessageProps = {
  message: ChatMessage;
  onRetry: () => void;
  isEditing: boolean;
  onEdit: () => void;
  onEditSubmit: (newPromptData: AIPromptData) => void;
  onEditCancel: () => void;
  isLastMessageStreaming: boolean;
  isGeneratingTheme: boolean;
};

export default function Message({
  message,
  onRetry,
  isEditing,
  onEdit,
  onEditSubmit,
  onEditCancel,
  isLastMessageStreaming,
  isGeneratingTheme,
}: MessageProps) {
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";

  const showMessageActions = !isLastMessageStreaming;

  return (
    <div className={cn("flex w-full items-start gap-4", isUser ? "justify-end" : "justify-start")}>
      <div className={cn("flex w-full max-w-[90%] items-start", isUser ? "justify-end" : "")}>
        <div
          className={cn(
            "group/message relative flex w-full flex-col gap-2 wrap-anywhere whitespace-pre-wrap"
          )}
        >
          {isUser && (
            <UserMessage
              message={message}
              isEditing={isEditing}
              onRetry={onRetry}
              onEdit={onEdit}
              onEditSubmit={onEditSubmit}
              onEditCancel={onEditCancel}
              isGeneratingTheme={isGeneratingTheme}
            />
          )}

          {isAssistant && (
            <AssistantMessage message={message} isLastMessageStreaming={isLastMessageStreaming} />
          )}

          {showMessageActions && (
            <MessageActions
              message={message}
              onRetry={onRetry}
              onEdit={onEdit}
              isEditing={isEditing}
              isGeneratingTheme={isGeneratingTheme}
            />
          )}
        </div>
      </div>
    </div>
  );
}

interface AssistantMessageProps {
  message: ChatMessage;
  isLastMessageStreaming: boolean;
}

function AssistantMessage({ message, isLastMessageStreaming }: AssistantMessageProps) {
  const themeState = useEditorStore((state) => state.themeState);
  // 正常路径的卡片由 tool-generateTheme 渲染；只有模型没走工具时才启用文字里抠 JSON 的兜底
  const hasThemeToolPart = message.parts.some((part) => part.type === "tool-generateTheme");
  // 检索前置的候选（可能为空：无信号或用户显式给了颜色时就不检索）
  const basedOnText = formatBasedOn(message.metadata?.basedOn);
  const contrastCaption = formatContrastCaption(message.metadata?.contrast);

  return (
    <div className="flex items-start gap-3">
      {isLastMessageStreaming ? (
        <div className="relative flex size-8 shrink-0 items-center justify-center">
          <LoadingLogo />
        </div>
      ) : (
        <div
          className={cn(
            "border-border/40 bg-background shadow-sm relative flex size-8 shrink-0 items-center justify-center rounded-full border-[length:var(--border-width)] select-none"
          )}
        >
          <Logo className={cn("text-foreground size-5")} />
        </div>
      )}

      <div className="relative flex w-full flex-col gap-3 mt-1.5">
        {message.parts.map((part, idx) => {
          const { type } = part;
          const key = `message-${message.id}-part-${idx}`;

          if (type === "text") {
            return (
              <AssistantTextPart
                key={key}
                text={part.text}
                animate={isLastMessageStreaming}
                withFallbackCard={!hasThemeToolPart}
                currentMode={themeState.currentMode}
              />
            );
          }

          if (type === "tool-generateTheme") {
            const { state } = part;

            if (state === "output-available") {
              const themeStyles = part.output as ThemeStyles;
              return (
                <div key={key} className="flex flex-col gap-1.5">
                  {message.metadata?.suggestedName ? (
                    <p className="px-0.5 text-xs">
                      <span className="text-muted-foreground">主题名：</span>
                      <span className="text-foreground font-medium">{message.metadata.suggestedName}</span>
                      <span className="text-muted-foreground/70">（保存时可改）</span>
                    </p>
                  ) : null}
                  <ChatThemePreview
                    status="complete"
                    themeStyles={themeStyles}
                    suggestedName={message.metadata?.suggestedName}
                    className="p-0 border-border/40 shadow-sm overflow-hidden rounded-xl"
                  >
                    <ScrollArea className="h-48">
                      <div className="p-3">
                        <ColorPreview styles={themeStyles} currentMode={themeState.currentMode} />
                      </div>
                    </ScrollArea>
                  </ChatThemePreview>
                  {basedOnText ? (
                    <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 px-0.5 text-xs">
                      <span>
                        {basedOnText}
                        <span className="opacity-60">（只取骨架，颜色按你的描述重算）</span>
                      </span>
                      <ShortlistFeedback slugs={(message.metadata?.basedOn ?? []).map((item) => item.slug)} />
                    </p>
                  ) : null}
                  {contrastCaption ? (
                    <p
                      className={cn(
                        "px-0.5 text-xs",
                        contrastCaption.tone === "ok" ? "text-muted-foreground" : "text-destructive/90"
                      )}
                    >
                      {contrastCaption.text}
                    </p>
                  ) : null}
                </div>
              );
            }

            if (state === "output-error") {
              return <ChatThemePreview key={key} status="error" className="p-0" />;
            }

            return <ChatThemePreview key={key} status="loading" className="p-0" />;
          }
        })}
      </div>
    </div>
  );
}

interface AssistantTextPartProps {
  text: string;
  animate: boolean;
  withFallbackCard: boolean;
  currentMode: ThemeEditorPreviewProps["currentMode"];
}

/**
 * 普通文字段。withFallbackCard 只在「整条回复没有 tool 卡片」时开启：
 * 模型偶尔会把主题 JSON 直接写进正文，这里把 JSON 从可见文字里摘掉，
 * 解析成功就补一张同样的主题卡片，至少不把一屏代码摊给用户。
 */
function AssistantTextPart({ text, animate, withFallbackCard, currentMode }: AssistantTextPartProps) {
  const parsed = useMemo(
    () => (withFallbackCard ? extractThemeJson(text) : { text, themeStyles: null }),
    [text, withFallbackCard]
  );

  return (
    <>
      {parsed.text ? (
        <StreamText
          text={parsed.text}
          className="w-fit text-sm leading-relaxed"
          animate={animate}
          markdown
        />
      ) : null}

      {parsed.themeStyles ? (
        <ChatThemePreview
          status="complete"
          themeStyles={parsed.themeStyles}
          className="p-0 border-border/40 shadow-sm overflow-hidden rounded-xl"
        >
          <ScrollArea className="h-48">
            <div className="p-3">
              <ColorPreview styles={parsed.themeStyles} currentMode={currentMode} />
            </div>
          </ScrollArea>
        </ChatThemePreview>
      ) : null}
    </>
  );
}

interface UserMessageProps {
  message: ChatMessage;
  isEditing: boolean;
  onRetry: () => void;
  onEdit: () => void;
  onEditSubmit: (newPromptData: AIPromptData) => void;
  onEditCancel: () => void;
  isGeneratingTheme: boolean;
}

function UserMessage({
  message,
  isEditing,
  onEditSubmit,
  onEditCancel,
  isGeneratingTheme,
}: UserMessageProps) {
  const promptData = message.metadata?.promptData;
  const shouldDisplayMsgContent = promptData?.content?.trim() != "";

  const getDisplayContent = () => {
    if (promptData) {
      return buildAIPromptRender(promptData);
    }

    return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
  };

  const msgContent = getDisplayContent();

  const getImagesToDisplay = () => {
    const images = promptData?.images ?? [];

    if (images.length === 1) {
      const image = images[0];
      if (image) {
        return (
          <div className="self-end mb-2">
            <ChatImagePreview src={image.url} alt="图片预览" className="rounded-xl border-[length:var(--border-width)] border-border/20 shadow-sm" />
          </div>
        );
      }
    } else if (images.length > 1) {
      return (
        <div className="flex flex-row flex-wrap items-center justify-end gap-2 self-end mb-2">
          {images.map((image, idx) => (
            <div key={idx} className="aspect-square size-full max-w-32 flex-1">
              <ChatImagePreview
                className="size-full object-cover rounded-xl border-[length:var(--border-width)] border-border/20 shadow-sm"
                src={image.url}
                alt="图片预览"
              />
            </div>
          ))}
        </div>
      );
    }

    return null;
  };

  const msgImages = getImagesToDisplay();

  if (isEditing) {
    return (
      <MessageEditForm
        key={message.id}
        message={message}
        onEditSubmit={onEditSubmit}
        onEditCancel={onEditCancel}
        disabled={isGeneratingTheme}
      />
    );
  }

  return (
    <div className="relative flex flex-col items-end gap-1">
      {msgImages}

      {shouldDisplayMsgContent && (
        <div
          className={cn(
            "bg-primary text-primary-foreground w-fit self-end rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm shadow-sm leading-relaxed"
          )}
        >
          {msgContent}
        </div>
      )}
    </div>
  );
}
