"use client";

import { Theme } from "@/types/theme";
import { formatDate } from "@/utils/format-date";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TagSelector } from "@/components/tag-selector";
import {
  MoreVertical,
  Trash2,
  History,
  Edit,
  Loader2,
  Zap,
  ExternalLink,
  Copy,
  Globe,
  GlobeLock,
  Tag,
  BadgeCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useEditorStore } from "@/store/editor-store";
import { useDeleteTheme } from "@/hooks/themes";
import {
  usePublishTheme,
  useUnpublishTheme,
  useUpdateCommunityThemeTags,
} from "@/hooks/themes";
import { getCommunityDataForTheme } from "@/actions/community-themes";
import Link from "next/link";
import { toast } from "@/components/ui/use-toast";
import { ThemePreview } from "@/components/theme-preview";
import { VerifiedBadge } from "@/components/verified-badge";
import {
  AttributionFields,
  EMPTY_ATTRIBUTION,
  type AttributionValue,
} from "@/components/community/attribution-fields";
import type { VerificationSummary } from "@/utils/verification-summary";
import { useThemeVerification } from "@/hooks/use-theme-verification";
import { ThemeCardDeleteDialog } from "./theme-card-delete-dialog";
import { ThemeCardHistoryDialogs } from "./theme-card-history-dialogs";
import { ThemeCardVerifyDialog } from "./theme-card-verify-dialog";

interface ThemeCardProps {
  theme: Theme;
  isPublished?: boolean;
  /** 服务端现算的三项判定，作为徽章初始状态 */
  verification: VerificationSummary;
  className?: string;
}

export function ThemeCard({
  theme,
  isPublished = false,
  verification: initialVerification,
  className,
}: ThemeCardProps) {
  const themeState = useEditorStore((state) => state.themeState);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const deleteThemeMutation = useDeleteTheme();
  const publishMutation = usePublishTheme();
  const unpublishMutation = useUnpublishTheme();
  const updateTagsMutation = useUpdateCommunityThemeTags();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [showEditTagsDialog, setShowEditTagsDialog] = useState(false);
  const [showVersionsDialog, setShowVersionsDialog] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [attribution, setAttribution] = useState<AttributionValue>(EMPTY_ATTRIBUTION);
  const [tagsLoading, setTagsLoading] = useState(false);
  const mode = themeState.currentMode;

  const verification = useThemeVerification(theme.id, initialVerification);

  const handleDelete = () => {
    setShowDeleteDialog(true);
  };

  const handleConfirmDelete = () => {
    deleteThemeMutation.mutate(theme.id, {
      onSuccess: () => {
        setShowDeleteDialog(false);
      },
    });
  };

  const handleQuickApply = () => {
    // 应用另一个主题后必须切断当前预设：否则保存对话框会把它当作对原主题的修改，
    // 点「更新」就把别人的样式写进了原来的主题。
    setThemeState({
      ...themeState,
      preset: undefined,
      styles: theme.styles,
    });
    useEditorStore.getState().saveThemeCheckpoint();
  };

  const handleShare = () => {
    // 构建期 NEXT_PUBLIC_SITE_URL 可能是空串（Docker 默认 build arg），
    // 空串不能被 ?? 当成「已配置」，否则分享链接会退化成相对路径。
    const origin = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "");
    const url = `${origin}/themes/${theme.id}`;
    void navigator.clipboard.writeText(url);
    toast({
      title: "主题链接已复制到剪贴板！",
    });
  };

  const handlePublish = () => {
    setShowPublishDialog(true);
  };

  const handleConfirmPublish = () => {
    publishMutation.mutate(
      { themeId: theme.id, tags: selectedTags, attribution },
      {
        onSuccess: () => {
          setShowPublishDialog(false);
          setSelectedTags([]);
          setAttribution(EMPTY_ATTRIBUTION);
        },
      }
    );
  };

  const handleEditTags = async () => {
    if (tagsLoading) return;
    setTagsLoading(true);
    try {
      // 必须先把现有标签读回来：更新接口是整组替换，空选保存会清光原有标签
      const data = await getCommunityDataForTheme(theme.id);
      if (!data) {
        toast({
          title: "读取标签失败",
          description: "暂时读不到现有标签，请稍后再试。",
          variant: "destructive",
        });
        return;
      }
      setSelectedTags(data.tags);
      setShowEditTagsDialog(true);
    } finally {
      setTagsLoading(false);
    }
  };

  const handleConfirmEditTags = () => {
    updateTagsMutation.mutate(
      { themeId: theme.id, tags: selectedTags },
      {
        onSuccess: () => {
          setShowEditTagsDialog(false);
          setSelectedTags([]);
        },
      }
    );
  };

  const handleUnpublish = () => {
    unpublishMutation.mutate(theme.id);
  };

  return (
    <Card
      className={cn(
        "group overflow-hidden border shadow-sm transition-all duration-300 hover:shadow-md",
        className
      )}
    >
      <div className="relative h-36 w-full overflow-hidden bg-muted">
        <ThemePreview
          styles={theme.styles[mode]}
          name={theme.name}
          className="transition-transform duration-300 group-hover:scale-105"
        />
      </div>

      <div className="bg-background flex items-center justify-between p-4">
        <div className="flex items-center gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className={cn("text-foreground text-sm font-medium")}>
                {theme.name}
              </h3>
              {verification.verification.ok && (
                <VerifiedBadge title="已验证：对比度、规则（与令牌一致）、CJK 三项都通过" />
              )}
              {isPublished && (
                <Badge
                  variant="secondary"
                  className="text-[10px] px-1.5 py-0"
                >
                  已发布
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground text-xs">
              {formatDate(theme.createdAt, { day: "numeric", month: "short", year: "numeric" })}
            </p>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger>
            <div className="hover:bg-accent rounded-md p-2">
              <MoreVertical className="text-muted-foreground h-4 w-4" />
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="bg-popover w-48">
            <DropdownMenuItem onClick={handleQuickApply} className="gap-2">
              <Zap className="h-4 w-4" />
              快速应用
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="gap-2">
              <Link href={`/themes/${theme.id}`} target="_blank">
                <ExternalLink className="h-4 w-4" />
                打开主题
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="gap-2">
              <Link href={`/editor/theme/${theme.id}`}>
                <Edit className="h-4 w-4" />
                编辑主题
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => setShowVersionsDialog(true)}
              className="gap-2"
            >
              <History className="h-4 w-4" />
              版本历史
            </DropdownMenuItem>
            <DropdownMenuItem onClick={verification.openDialog} className="gap-2">
              <BadgeCheck className="h-4 w-4" />
              提交验证
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleShare} className="gap-2">
              <Copy className="h-4 w-4" />
              复制链接
            </DropdownMenuItem>
            <DropdownMenuSeparator className="mx-2" />
            {isPublished ? (
              <>
                <DropdownMenuItem
                  onClick={handleEditTags}
                  className="gap-2"
                  disabled={tagsLoading}
                >
                  {tagsLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Tag className="h-4 w-4" />
                  )}
                  编辑标签
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleUnpublish}
                  className="gap-2"
                  disabled={unpublishMutation.isPending}
                >
                  {unpublishMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <GlobeLock className="h-4 w-4" />
                  )}
                  取消发布到社区
                </DropdownMenuItem>
              </>
            ) : (
              <DropdownMenuItem
                onClick={handlePublish}
                className="gap-2"
                disabled={publishMutation.isPending}
              >
                {publishMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
                发布到社区
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator className="mx-2" />
            <DropdownMenuItem
              onClick={handleDelete}
              className="text-destructive focus:text-destructive gap-2"
              disabled={deleteThemeMutation.isPending}
            >
              {deleteThemeMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              删除主题
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ThemeCardDeleteDialog
        themeName={theme.name}
        isPublished={isPublished}
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        pending={deleteThemeMutation.isPending}
        onConfirm={handleConfirmDelete}
      />

      <ThemeCardHistoryDialogs
        themeId={theme.id}
        open={showVersionsDialog}
        onOpenChange={setShowVersionsDialog}
      />

      <Dialog open={showPublishDialog} onOpenChange={setShowPublishDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              将「{theme.name}」发布到社区？
            </DialogTitle>
            <DialogDescription>
              你的主题将在社区页面公开展示，你可以随时取消发布。
            </DialogDescription>
          </DialogHeader>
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
            <Button
              variant="outline"
              onClick={() => setShowPublishDialog(false)}
            >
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
                "Publish"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showEditTagsDialog} onOpenChange={setShowEditTagsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑标签</DialogTitle>
            <DialogDescription>
              更新「{theme.name}」的标签。
            </DialogDescription>
          </DialogHeader>
          <TagSelector
            selectedTags={selectedTags}
            onTagsChange={setSelectedTags}
            disabled={updateTagsMutation.isPending}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowEditTagsDialog(false)}
            >
              取消
            </Button>
            <Button
              onClick={handleConfirmEditTags}
              disabled={updateTagsMutation.isPending}
            >
              {updateTagsMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  保存中…
                </>
              ) : (
                "保存标签"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ThemeCardVerifyDialog
        themeId={theme.id}
        themeName={theme.name}
        open={verification.open}
        onOpenChange={verification.handleOpenChange}
        verification={verification.verification}
        verifying={verification.verifying}
        error={verification.error}
      />
    </Card>
  );
}

