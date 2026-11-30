"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import { revokeMyOtherSessions, revokeSessionById } from "@/actions/account";

/**
 * 会话摘要。
 *
 * 刻意**不含 token**：better-auth 的列表接口会把每个会话的 token 一起下发，
 * 那是 bearer 凭据；撤销改按 session id 走服务端 action 后，token 没有理由进浏览器。
 */
export interface SessionSummary {
  id: string;
  createdAt: string | Date;
  expiresAt: string | Date;
  ipAddress: string | null;
  userAgent: string | null;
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

/**
 * 登录设备列表。
 *
 * 会话由服务端组件传入（`app/settings/account/page.tsx` 直接查库），
 * 不用 better-auth 的 `/list-sessions`：那个端点要求 freshAge（默认 24 小时）内的
 * 新会话，超时就 403 SESSION_NOT_FRESH，而撤销端点并不查 freshAge——
 * 结果是「能撤销却永远看不见列表」。服务端读库把这个矛盾整个去掉。
 */
export function SessionsSection({
  currentSessionId,
  sessions,
}: {
  currentSessionId: string;
  sessions: SessionSummary[];
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // 当前设备置顶，其余按登录时间倒序（服务端已按 createdAt 倒序，这里只把当前设备提前）
  const sorted = [...sessions].sort((a, b) => {
    if (a.id === currentSessionId) return -1;
    if (b.id === currentSessionId) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const otherCount = sessions.filter((row) => row.id !== currentSessionId).length;

  const handleRevoke = async (sessionId: string) => {
    setPendingId(sessionId);
    const result = await revokeSessionById(sessionId);
    setPendingId(null);

    if (!result.success) {
      toast({
        title: "退出该设备失败",
        description: result.error.message,
        variant: "destructive",
      });
      return;
    }
    toast({ title: "已退出该设备" });
    router.refresh();
  };

  const handleRevokeOthers = async () => {
    setPendingId("*");
    const result = await revokeMyOtherSessions();
    setPendingId(null);
    setConfirmOpen(false);

    if (!result.success) {
      toast({
        title: "操作失败",
        description: result.error.message,
        variant: "destructive",
      });
      return;
    }
    toast({ title: "其它设备已全部退出" });
    router.refresh();
  };

  return (
    <div className="rounded-lg border p-6">
      <h3 className="text-lg font-semibold">登录设备</h3>
      <p className="text-muted-foreground mt-1 text-sm">
        退出不认识的设备可以立刻让它失去登录状态。
      </p>

      <div className="mt-4 space-y-3">
        {sorted.length === 0 ? (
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
                    disabled={pendingId !== null}
                    onClick={() => void handleRevoke(row.id)}
                  >
                    {pendingId === row.id ? <Loader2 className="size-4 animate-spin" /> : null}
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
        disabled={otherCount === 0 || pendingId !== null}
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
            <AlertDialogCancel disabled={pendingId !== null}>取消</AlertDialogCancel>
            <Button disabled={pendingId !== null} onClick={() => void handleRevokeOthers()}>
              {pendingId === "*" ? <Loader2 className="size-4 animate-spin" /> : null}
              确认退出
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
