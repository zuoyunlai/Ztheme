"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { authClient } from "@/lib/auth-client";
import { useAuthStore } from "@/store/auth-store";
import { PRO_UPSELL_HINT_SHORT } from "@/utils/pro-upsell";
import type { AuditExplain } from "@/lib/ai/assist-schemas";

/**
 * 审计页的 AI 解释面板：只解释与排序，不改主题值。
 * 判定仍以页面上的审计结果为准。
 */
export function AuditExplainPanel({ themeId }: { themeId: string }) {
  const { data: session } = authClient.useSession();
  const { openAuthDialog } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AuditExplain | null>(null);

  const handleClick = async () => {
    if (!session?.user) {
      openAuthDialog("signin");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/audit/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ themeId }),
      });
      const data = (await res.json().catch(() => null)) as
        | { result?: AuditExplain; message?: string }
        | null;

      if (!res.ok || !data?.result) {
        if (res.status === 401) {
          openAuthDialog("signin");
          return;
        }
        throw new Error(
          data?.message ??
            (res.status === 402 ? PRO_UPSELL_HINT_SHORT : "暂时无法生成解释，请稍后再试。")
        );
      }

      setResult(data.result);
    } catch (error) {
      toast({
        title: "AI 解释失败",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mt-8 rounded-xl border-[length:var(--border-width)] bg-muted/20 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="text-primary size-4" />
            AI 解释与修复优先级
          </h2>
          <p className="text-muted-foreground text-xs">
            基于上面的审计结果解释该先改什么；不替代判定，也不会改动主题。
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={handleClick} disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 size-3.5 animate-spin" />
              正在分析
            </>
          ) : (
            "让 AI 解释"
          )}
        </Button>
      </div>

      {result && (
        <div className="mt-4 space-y-4 text-sm">
          <p className="text-muted-foreground leading-relaxed">{result.summary}</p>
          {result.priorities.length > 0 ? (
            <ol className="space-y-3">
              {result.priorities.map((item, index) => (
                <li key={`${item.token}-${index}`} className="rounded-lg border-[length:var(--border-width)] bg-background p-3">
                  <p className="font-medium">
                    {index + 1}. <code className="font-mono text-xs">{item.token}</code>
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">{item.action}</p>
                  <p className="text-muted-foreground mt-1 text-xs">{item.reason}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-xs">模型没有给出需要优先修改的项。</p>
          )}
          {result.limitations && (
            <p className="text-muted-foreground text-xs">限制：{result.limitations}</p>
          )}
        </div>
      )}
    </section>
  );
}
