"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { authClient } from "@/lib/auth-client";
import { useEditorStore } from "@/store/editor-store";
import { useAuthStore } from "@/store/auth-store";
import { PRO_UPSELL_HINT_SHORT } from "@/utils/pro-upsell";
import { applyGeneratedTheme } from "@/hooks/use-apply-generated-theme";
import type { ThemeStyles } from "@/types/theme";

type ExtractResult = {
  styles: ThemeStyles;
  signals: { colors: string[]; variableCount: number; fonts: string[] };
  verification: {
    ok: boolean;
    contrast: { ok: boolean; fails: string[]; unknown: string[] };
    rules: { ok: boolean; failed: string[] };
    cjk: { ok: boolean };
  };
  note?: string;
};

export function ExtractForm() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { openAuthDialog } = useAuthStore();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExtractResult | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!url.trim()) return;

    if (!session?.user) {
      openAuthDialog("signin");
      return;
    }

    setLoading(true);
    setResult(null);
    try {
      const res = await fetch("/api/theme/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = (await res.json().catch(() => null)) as
        | ExtractResult
        | { message?: string }
        | null;

      if (!res.ok || !data || !("styles" in data)) {
        if (res.status === 401) {
          openAuthDialog("signin");
          return;
        }
        throw new Error(
          (data as { message?: string } | null)?.message ??
            (res.status === 402 ? PRO_UPSELL_HINT_SHORT : "提取失败，请稍后再试。")
        );
      }

      setResult(data);
    } catch (error) {
      toast({
        title: "提取失败",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const applyToEditor = () => {
    if (!result) return;
    applyGeneratedTheme(result.styles);
    useEditorStore.getState().saveThemeCheckpoint();
    router.push("/editor/theme");
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <Input
          type="url"
          required
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com"
          aria-label="网页地址"
          className="h-11"
        />
        <Button type="submit" className="h-11 shrink-0" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              正在提取
            </>
          ) : (
            "提取主题"
          )}
        </Button>
      </form>

      {result && (
        <div className="space-y-5 rounded-xl border-[length:var(--border-width)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">提取结果</p>
              <p className="text-muted-foreground text-xs">
                {result.signals.colors.length} 个颜色 · {result.signals.variableCount} 个 CSS 变量
              </p>
            </div>
            <Button onClick={applyToEditor}>
              在编辑器中打开
              <ArrowRight className="ml-1 size-4" />
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            {result.signals.colors.slice(0, 16).map((color) => (
              <span
                key={color}
                title={color}
                className="size-8 rounded-md border-[length:var(--border-width)]"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>

          <ul className="space-y-2 text-sm">
            {[
              { label: "对比度", ok: result.verification.contrast.ok },
              { label: "规则", ok: result.verification.rules.ok },
              { label: "CJK 字体回退", ok: result.verification.cjk.ok },
            ].map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                {item.ok ? (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                ) : (
                  <XCircle className="text-destructive size-4" />
                )}
                <span>{item.label}</span>
                <span className="text-muted-foreground text-xs">
                  {item.ok ? "通过" : "未通过，请在编辑器中继续调整"}
                </span>
              </li>
            ))}
          </ul>

          {result.verification.contrast.fails.length > 0 && (
            <ul className="text-muted-foreground space-y-1 text-xs">
              {result.verification.contrast.fails.slice(0, 5).map((item) => (
                <li key={item}>· {item}</li>
              ))}
            </ul>
          )}

          {result.note && <p className="text-muted-foreground text-xs">模型备注：{result.note}</p>}
        </div>
      )}
    </div>
  );
}
