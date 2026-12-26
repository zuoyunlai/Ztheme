"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useRestoreThemeVersion,
  useThemeVersionDiff,
  useThemeVersions,
} from "@/hooks/themes";
import type { ThemeVersionSummary } from "@/actions/theme-versions";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/utils/format-date";
import type { TokenChange } from "@/utils/theme-token-diff";
import { ArrowRight, GitCompare, Loader2 } from "lucide-react";
import { useState } from "react";

/**
 * 版本历史 + 版本差异两个弹窗。
 *
 * 差异对（from/to）只在这里存在：卡片菜单只负责把历史弹窗打开，
 * 点某一版的「变更」时再就地取两版对比，卡片本身不需要知道这些状态。
 */
type ThemeCardHistoryDialogsProps = {
  themeId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ThemeCardHistoryDialogs({
  themeId,
  open,
  onOpenChange,
}: ThemeCardHistoryDialogsProps) {
  const { data: versionsResult, isLoading: versionsLoading } = useThemeVersions(themeId, open);
  const restoreVersionMutation = useRestoreThemeVersion();
  const [diffPair, setDiffPair] = useState<{ from: number; to: number } | null>(null);
  const { data: diffResult, isLoading: diffLoading } = useThemeVersionDiff(
    themeId,
    diffPair,
    !!diffPair
  );
  const versionNumbers = new Set((versionsResult ?? []).map((v) => v.version));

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
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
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
            <ul className="divide-border divide-y-[length:var(--border-width)]">
              {versionsResult.map((v: ThemeVersionSummary) => (
                <li key={v.version} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">v{v.version} · {v.name}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatDateTime(v.createdAt)}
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
                      onClick={() => restoreVersionMutation.mutate({ themeId, version: v.version })}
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

      <Dialog open={!!diffPair} onOpenChange={(next) => !next && setDiffPair(null)}>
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
                  <ul className="divide-border divide-y-[length:var(--border-width)] rounded-md border-[length:var(--border-width)]">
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
    </>
  );
}

function formatDiffScope(scope: string): string {
  if (scope === "light") return "亮色 light";
  if (scope === "dark") return "暗色 dark";
  const match = /^brand:([^:]+):(light|dark)$/.exec(scope);
  if (!match) return scope;
  return `品牌 ${match[1]} · ${match[2] === "light" ? "亮色" : "暗色"}`;
}
