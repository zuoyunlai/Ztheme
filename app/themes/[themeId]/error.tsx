"use client";

import { useEffect } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { Button } from "@/components/ui/button";

export default function ThemeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // 这个边界会吃掉整段错误，global-error 收不到，必须在这里上报。
    // digest 存在说明是服务端抛错转发到客户端，onRequestError 已上报过，避免双条事件。
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);

  return (
    <main className="bg-background flex min-h-screen items-center justify-center">
      <div className="text-center">
        <h1 className="mb-4 text-4xl font-bold">出错了！</h1>
        <p className="text-muted-foreground mb-8">
          加载这个主题时出错，请稍后重试。
        </p>
        <div className="space-x-4">
          <Button onClick={reset}>重试</Button>
          <Button variant="outline" asChild>
            <Link href="/settings">返回设置</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
