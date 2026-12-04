"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";

/** 复制徽章 Markdown；成功后用 aria-live 告知读屏器。 */
export function CopyBadge({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 剪贴板被浏览器拒绝时保持原状，用户仍可手动选中复制
    }
  };

  return (
    <div className="space-y-2">
      <pre className="bg-muted overflow-x-auto rounded-md border p-3 text-xs" tabIndex={0} role="region" aria-label="主题令牌 JSON">
        <code>{value}</code>
      </pre>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={handleCopy}>
          {copied ? <Check className="mr-1.5 size-3.5" /> : <Copy className="mr-1.5 size-3.5" />}
          {copied ? "已复制" : "复制 Markdown"}
        </Button>
        <span aria-live="polite" className="sr-only">
          {copied ? "已复制" : ""}
        </span>
      </div>
    </div>
  );
}
