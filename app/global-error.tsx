"use client";

import { Button } from "@/components/ui/button";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // 服务端抛错会带 digest 转发到客户端，instrumentation.onRequestError 已上报；
    // 这里只补纯客户端异常，避免同一错误产生两条事件。
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body className="bg-background text-foreground flex min-h-screen items-center justify-center p-6">
        <main className="max-w-md text-center">
          <h1 className="text-2xl font-semibold">页面暂时无法显示</h1>
          <p className="text-muted-foreground mt-3 text-sm">
            异常已记录。请重试；若持续出现，请稍后再来。
          </p>
          <Button className="mt-6" onClick={reset}>
            重试
          </Button>
        </main>
      </body>
    </html>
  );
}
