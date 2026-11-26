"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MonitorSmartphone } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { authClient } from "@/lib/auth-client";

interface SessionRow {
  id: string;
  token: string;
  createdAt: string | Date;
  expiresAt: string | Date;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** 只提取浏览器与系统，不引入 UA 解析依赖 */
function describeAgent(userAgent?: string | null): string {
  if (!userAgent) return "未知设备";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Chrome\//.test(userAgent)
      ? "Chrome"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "浏览器";
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Mac OS X/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /iPhone|iPad/.test(userAgent)
          ? "iOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}

function formatTime(value: string | Date): string {
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

export function SessionsSection({ currentSessionId }: { currentSessionId: string }) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await authClient.listSessions();
    if (error) {
      toast({ title: "设备列表加载失败", variant: "destructive" });
    }
    setSessions((data as SessionRow[] | null) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 当前设备置顶，其余按登录时间倒序
  const sorted = [...sessions].sort((a, b) => {
    if (a.id === currentSessionId) return -1;
    if (b.id === currentSessionId) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const otherCount = sessions.filter((row) => row.id !== currentSessionId).length;

  const handleRevoke = async (token: string) => {
    setPendingToken(token);
    const { error } = await authClient.revokeSession({ token });
    setPendingToken(null);

    if (error) {
      toast({ title: "退出该设备失败", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "已退出该设备" });
    await load();
  };

  const handleRevokeOthers = async () => {
    setPendingToken("*");
    const { error } = await authClient.revokeOtherSessions();
    setPendingToken(null);
    setConfirmOpen(false);

    if (error) {
      toast({ title: "操作失败", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "其它设备已全部退出" });
    await load();
  };

  return (
    <div className="rounded-lg border p-6">
      <h3 className="text-lg font-semibold">登录设备</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        退出不认识的设备可以立刻让它失去登录状态。
      </p>

      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" /> 加载中…
          </p>
        ) : sorted.length === 0 ? (
          <p className="text-muted-foreground text-sm">暂无登录会话</p>
        ) : (
          sorted.map((row) => {
            const isCurrent = row.id === currentSessionId;
            return (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <MonitorSmartphone className="text-muted-foreground size-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {describeAgent(row.userAgent)}
                      {isCurrent ? <Badge variant="secondary">当前设备</Badge> : null}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      登录于 {formatTime(row.createdAt)}
                      {row.ipAddress ? ` · ${row.ipAddress}` : ""}
                    </p>
                  </div>
                </div>

                {/* 当前设备不提供踢出，否则这个页面自己就先失效了 */}
                {!isCurrent ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pendingToken !== null}
                    onClick={() => void handleRevoke(row.token)}
                  >
                    {pendingToken === row.token ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : null}
                    退出
                  </Button>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <Button
        variant="outline"
        size="sm"
        className="mt-4"
        disabled={otherCount === 0 || pendingToken !== null}
        onClick={() => setConfirmOpen(true)}
      >
        退出其它所有设备（{otherCount}）
      </Button>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>退出其它所有设备？</AlertDialogTitle>
            <AlertDialogDescription>
              除当前设备外的 {otherCount} 个会话会立即失效，需要重新登录。当前设备保持登录。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pendingToken !== null}>取消</AlertDialogCancel>
            <Button disabled={pendingToken !== null} onClick={() => void handleRevokeOthers()}>
              {pendingToken === "*" ? <Loader2 className="size-4 animate-spin" /> : null}
              确认退出
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
