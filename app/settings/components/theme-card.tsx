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
  ArrowRight,
  GitCompare,
  BadgeCheck,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useEditorStore } from "@/store/editor-store";
import { useDeleteTheme } from "@/hooks/themes";
import {
  usePublishTheme,
  useThemeVersions,
  useThemeVersionDiff,
  useRestoreThemeVersion,
  useUnpublishTheme,
  useUpdateCommunityThemeTags,
} from "@/hooks/themes";
import { getCommunityDataForTheme } from "@/actions/community-themes";
import type { TokenChange } from "@/utils/theme-token-diff";
import Link from "next/link";
import { toast } from "@/components/ui/use-toast";
import { ThemePreview } from "@/components/theme-preview";
import { VerifiedBadge } from "@/components/verified-badge";
import {
  AttributionFields,
  EMPTY_ATTRIBUTION,
  type AttributionValue,
} from "@/components/community/attribution-fields";
import { verifyMyTheme } from "@/actions/themes";
import type { VerificationSummary } from "@/utils/verification-summary";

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
  const { data: versionsResult, isLoading: versionsLoading } = useThemeVersions(
    theme.id,
    showVersionsDialog
  );
  const restoreVersionMutation = useRestoreThemeVersion();
  const [diffPair, setDiffPair] = useState<{ from: number; to: number } | null>(null);
  const { data: diffResult, isLoading: diffLoading } = useThemeVersionDiff(
    theme.id,
    diffPair,
    !!diffPair
  );
  const versionNumbers = new Set((versionsResult ?? []).map((v) => v.version));
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [attribution, setAttribution] = useState<AttributionValue>(EMPTY_ATTRIBUTION);
  const [tagsLoading, setTagsLoading] = useState(false);
  const mode = themeState.currentMode;

  // 徽章以服务端现算结果为初始值；点「提交验证」后按最新 styles 重算并就地更新
  const [verification, setVerification] = useState<VerificationSummary>(initialVerification);
  const [showVerifyDialog, setShowVerifyDialog] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const runVerification = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const result = await verifyMyTheme(theme.id);
      if (result.success) {
        setVerification(result.data);
      } else {
        setVerifyError(result.error.message);
      }
    } catch (error) {
      setVerifyError(error instanceof Error ? error.message : "验证失败，请稍后重试");
    } finally {
      setVerifying(false);
    }
  };

  const handleOpenVerify = () => {
    setShowVerifyDialog(true);
    void runVerification();
  };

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

  // 差异按作用域分组，顺序沿用 diff 输出的稳定排序
  const changesByScope = (diffResult?.changes ?? []).reduce<
    Array<{ scope: string; items: TokenChange[] }>
  >((groups, change) => {
    const last = groups[groups.length - 1];
    if (last && last.scope === change.scope) {
      last.items.push(change);
    } else {
      groups.push({ scope: change.scope, items: [change] });
    }
    return groups;
  }, []);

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
              {verification.ok && (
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
            <DropdownMenuItem onClick={handleOpenVerify} className="gap-2">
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

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              确定要删除主题「{theme.name}」吗？
            </AlertDialogTitle>
            <AlertDialogDescription>
              此操作不可撤销，主题将被永久删除。
              {isPublished && " 同时会从社区中移除。"}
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
                  <div className="flex shrink-0 items-center gap-1.5">
                    {versionNumbers.has(v.version - 1) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDiffPair({ from: v.version - 1, to: v.version })}
                      >
                        <GitCompare className="size-3.5" />
                        变更
                      </Button>
                    )}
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
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!diffPair} onOpenChange={(open) => !open && setDiffPair(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              版本变更 v{diffPair?.from} → v{diffPair?.to}
            </DialogTitle>
            <DialogDescription>
              按 light / dark / 品牌分组列出令牌的增删改；两侧只比较真实存在的键。
            </DialogDescription>
          </DialogHeader>

          {diffLoading ? (
            <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              读取中…
            </div>
          ) : !diffResult ? (
            <p className="text-muted-foreground py-8 text-sm">暂时读不到这两版的差异。</p>
          ) : !diffResult.name.changed && diffResult.changes.length === 0 ? (
            <p className="text-muted-foreground py-8 text-sm">两版之间没有令牌差异。</p>
          ) : (
            <div className="space-y-4">
              {diffResult.name.changed && (
                <p className="text-sm">
                  主题名：
                  <span className="text-muted-foreground line-through">
                    {diffResult.name.before}
                  </span>{" "}
                  → {diffResult.name.after}
                </p>
              )}

              <div className="flex flex-wrap gap-1.5 text-xs">
                <Badge variant="secondary">新增 {diffResult.summary.added}</Badge>
                <Badge variant="secondary">删除 {diffResult.summary.removed}</Badge>
                <Badge variant="secondary">修改 {diffResult.summary.changed}</Badge>
              </div>

              {changesByScope.map(({ scope, items }) => (
                <div key={scope} className="space-y-1.5">
                  <p className="text-muted-foreground text-xs font-medium">{formatDiffScope(scope)}</p>
                  <ul className="divide-border divide-y rounded-md border">
                    {items.map((change) => (
                      <li
                        key={`${change.scope}:${change.token}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs"
                      >
                        <span className="font-mono">{change.token}</span>
                        <span className="flex items-center gap-1.5 font-mono">
                          <span
                            className={cn(
                              change.kind === "added" && "text-muted-foreground/50",
                              change.kind === "removed" && "text-destructive line-through"
                            )}
                          >
                            {change.before ?? "—"}
                          </span>
                          <ArrowRight className="text-muted-foreground size-3" />
                          <span
                            className={cn(
                              change.kind === "removed" && "text-muted-foreground/50",
                              change.kind === "added" && "text-emerald-600"
                            )}
                          >
                            {change.after ?? "—"}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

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
      <Dialog
        open={showVerifyDialog}
        onOpenChange={(open) => {
          setShowVerifyDialog(open);
          if (!open) setVerifyError(null);
        }}
      >
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>验证「{theme.name}」</DialogTitle>
            <DialogDescription>
              对比度、规则、CJK 三项都通过才会显示「已验证」徽章。
              <span className="block">验证按当前保存的内容现算，不会改动主题。</span>
            </DialogDescription>
          </DialogHeader>

          {verifying ? (
            <div className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              验证中…
            </div>
          ) : verifyError ? (
            <p className="text-destructive py-6 text-sm">验证失败：{verifyError}</p>
          ) : (
            <div className="space-y-4">
              <div
                className={cn(
                  "flex items-center gap-2 text-sm font-medium",
                  verification.ok ? "text-emerald-600" : "text-destructive"
                )}
              >
                {verification.ok ? (
                  <CheckCircle2 className="size-4" />
                ) : (
                  <XCircle className="size-4" />
                )}
                {verification.ok ? "三项都通过" : "未通过，原因如下"}
              </div>
              <ul className="space-y-3">
                {verification.checks.map((check) => (
                  <li key={check.id} className="rounded-md border p-3">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {check.ok ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : (
                        <XCircle className="text-destructive size-4" />
                      )}
                      {check.label}
                    </div>
                    <ul className="text-muted-foreground mt-1.5 space-y-1 text-xs">
                      {check.details.map((detail) => (
                        <li key={detail}>{detail}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter>
            {!verifying && !verification.ok && (
              <Button variant="outline" asChild>
                <Link href={`/editor/theme/${theme.id}`}>
                  <Edit className="mr-2 size-4" />
                  去编辑主题
                </Link>
              </Button>
            )}
            <Button onClick={() => setShowVerifyDialog(false)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function formatDiffScope(scope: string): string {
  if (scope === "light") return "亮色 light";
  if (scope === "dark") return "暗色 dark";
  const match = /^brand:([^:]+):(light|dark)$/.exec(scope);
  if (!match) return scope;
  return `品牌 ${match[1]} · ${match[2] === "light" ? "亮色" : "暗色"}`;
}
