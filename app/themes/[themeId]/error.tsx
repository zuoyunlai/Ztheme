"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function ThemeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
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
