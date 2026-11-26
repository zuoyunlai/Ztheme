"use client";

import { Theme } from "@/types/theme";
import type { ThemeVersionSummary } from "@/actions/theme-versions";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useEditorStore } from "@/store/editor-store";
import { useDeleteTheme } from "@/hooks/themes";
import {
  usePublishTheme,
  useThemeVersions,
  useRestoreThemeVersion,
  useUnpublishTheme,
  useUpdateCommunityThemeTags,
} from "@/hooks/themes";
import Link from "next/link";
import { toast } from "@/components/ui/use-toast";
import { ThemePreview } from "@/components/theme-preview";

interface ThemeCardProps {
  theme: Theme;
  isPublished?: boolean;
  className?: string;
}

export function ThemeCard({
  theme,
  isPublished = false,
  className,
}: ThemeCardProps) {
  const { themeState, setThemeState } = useEditorStore();
  const deleteThemeMutation = useDeleteTheme();
  const publishMutation = usePublishTheme();
  const unpublishMutation = useUnpublishTheme();
  const updateTagsMutation = useUpdateCommunityThemeTags();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [showEditTagsDialog, setShowEditTagsDialog] = useState(false);
  const [showVersionsDialog, setShowVersionsDialog] = useState(false);
  const { data: versionsResult, isLoading: versionsLoading } = useThemeVersions(
    theme.id,
    showVersionsDialog
  );
  const restoreVersionMutation = useRestoreThemeVersion();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const mode = themeState.currentMode;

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
    setThemeState({
      ...themeState,
      styles: theme.styles,
    });
  };

  const handleShare = () => {
    // 同上：分享链接跟随当前站点，而不是上游 tweakcn.com
    const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin).replace(/\/$/, "");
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
      { themeId: theme.id, tags: selectedTags },
      {
        onSuccess: () => {
          setShowPublishDialog(false);
          setSelectedTags([]);
        },
      }
    );
  };

  const handleEditTags = () => {
    setSelectedTags([]);
    setShowEditTagsDialog(true);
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
                >
                  <Tag className="h-4 w-4" />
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

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Are you sure you want to delete your {theme.name} theme?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete your
              theme.
              {isPublished &&
                " It will also be removed from the community."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteThemeMutation.isPending}
            >
              {deleteThemeMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  删除中…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={showVersionsDialog} onOpenChange={setShowVersionsDialog}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>版本历史</DialogTitle>
            <DialogDescription>
              每次保存记一版，最多保留 20 版。回滚本身也记为新的一版，历史只增不改。
            </DialogDescription>
          </DialogHeader>
          {versionsLoading ? (
            <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              读取中…
            </div>
          ) : !versionsResult || versionsResult.length === 0 ? (
            <p className="text-muted-foreground py-8 text-sm">
              还没有历史版本——先保存一次就会产生快照。
            </p>
          ) : (
            <ul className="divide-border divide-y">
              {versionsResult.map((v: ThemeVersionSummary) => (
                <li key={v.version} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">v{v.version} · {v.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(v.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={restoreVersionMutation.isPending}
                    onClick={() =>
                      restoreVersionMutation.mutate({ themeId: theme.id, version: v.version })
                    }
                  >
                    恢复
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={showPublishDialog} onOpenChange={setShowPublishDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Publish &quot;{theme.name}&quot; to the community?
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
              Update the tags for &quot;{theme.name}&quot;.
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
    </Card>
  );
}
