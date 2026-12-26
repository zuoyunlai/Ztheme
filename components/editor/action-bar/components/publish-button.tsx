"use client";

import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TagSelector } from "@/components/tag-selector";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { PRO_UPSELL_HINT_SHORT } from "@/utils/pro-upsell";
import { Copy, Globe, Loader2, Sparkles } from "lucide-react";
import posthog from "posthog-js";
import { useState } from "react";
import { usePublishTheme } from "@/hooks/themes";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import {
  AttributionFields,
  EMPTY_ATTRIBUTION,
  type AttributionValue,
} from "@/components/community/attribution-fields";

interface PublishButtonProps {
  themeId: string;
  isPublished: boolean;
  disabled?: boolean;
  className?: string;
}

export function PublishButton({
  themeId,
  isPublished,
  disabled,
  className,
}: PublishButtonProps) {
  const publishMutation = usePublishTheme();
  const { copyToClipboard } = useCopyToClipboard();
  const [showDialog, setShowDialog] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [attribution, setAttribution] = useState<AttributionValue>(EMPTY_ATTRIBUTION);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  if (isPublished) {
    return (
      <TooltipWrapper label="已发布到社区" asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("text-muted-foreground", className)}
          disabled
        >
          <Globe className="size-3.5" />
          <span className="hidden text-sm md:block">已发布</span>
        </Button>
      </TooltipWrapper>
    );
  }

  const handleConfirmPublish = () => {
    publishMutation.mutate(
      { themeId, tags: selectedTags, attribution },
      {
        onSuccess: () => {
          setShowDialog(false);
          setSelectedTags([]);
          setAttribution(EMPTY_ATTRIBUTION);
          setSuggestion(null);
          // 发布是供给侧的起点：没有这条事件，「社区有多少主题是发出来的」无从度量
          try {
            posthog.capture("PUBLISH_THEME", {
              themeId,
              tagCount: selectedTags.length,
            });
          } catch (error) {
            console.error("记录到 PostHog 失败：", error);
          }
        },
      }
    );
  };

  const handleSuggestTags = async () => {
    setSuggesting(true);
    try {
      const res = await fetch("/api/community/suggest-tags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ themeId }),
      });
      const data = (await res.json().catch(() => null)) as
        | { tags?: string[]; summary?: string; message?: string }
        | null;

      if (!res.ok) {
        throw new Error(
          res.status === 401
            ? "请先登录后再使用 AI 建议。"
            : (data?.message ??
              (res.status === 402 ? PRO_UPSELL_HINT_SHORT : "建议失败，请稍后再试。"))
        );
      }

      if (data?.tags?.length) setSelectedTags(data.tags);
      setSuggestion(data?.summary ?? null);
    } catch (error) {
      toast({
        title: "AI 建议失败",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setSuggesting(false);
    }
  };

  const handleCopySummary = () => {
    if (!suggestion) return;
    void copyToClipboard(suggestion, { title: "已复制简介" });
  };

  return (
    <>
      <TooltipWrapper label="发布到社区" asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(className)}
          disabled={disabled || publishMutation.isPending}
          onClick={() => setShowDialog(true)}
        >
          {publishMutation.isPending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Globe className="size-3.5" />
          )}
          <span className="hidden text-sm md:block">发布</span>
        </Button>
      </TooltipWrapper>

      <Dialog
        open={showDialog}
        onOpenChange={(open) => {
          setShowDialog(open);
          if (!open) setSuggestion(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>发布到社区？</DialogTitle>
            <DialogDescription>
              你的主题将在社区页面公开展示，你可以随时取消发布。
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">标签</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSuggestTags}
              disabled={suggesting || publishMutation.isPending}
            >
              {suggesting ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 size-3.5" />
              )}
              AI 建议标签
            </Button>
          </div>
          {suggestion && (
            <div className="bg-muted/50 flex items-start justify-between gap-3 rounded-md border-[length:var(--border-width)] px-3 py-2 text-sm">
              <p className="text-muted-foreground">{suggestion}</p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                onClick={handleCopySummary}
                aria-label="复制简介"
              >
                <Copy className="size-3.5" />
              </Button>
            </div>
          )}
          <TagSelector
            selectedTags={selectedTags}
            onTagsChange={setSelectedTags}
            disabled={publishMutation.isPending}
          />
          <AttributionFields
            value={attribution}
            onChange={setAttribution}
            disabled={publishMutation.isPending}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>
              取消
            </Button>
            <Button
              onClick={handleConfirmPublish}
              disabled={publishMutation.isPending}
            >
              {publishMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  发布中…
                </>
              ) : (
                "发布"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
