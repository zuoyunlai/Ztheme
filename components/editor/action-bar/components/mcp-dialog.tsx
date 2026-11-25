import { Button } from "@/components/ui/button";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/revola";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

interface MCPDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * 「AI 接入」弹窗。
 *
 * 刻意不依赖 shadcn：不给 mcp.json 配置、不指使用户安装任何 CLI。
 * 三条可选路径都是纯 HTTP——把地址或一条 curl 交给 AI 助手，它自己就能读。
 */
export function MCPDialog({ open, onOpenChange }: MCPDialogProps) {
  const { hasCopied, copyToClipboard } = useCopyToClipboard();
  const [origin, setOrigin] = useState("");
  // 每一行各自记「谁刚被复制」：共用 hook 的 hasCopied 会让四行同时变 ✓
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin);
  }, []);

  const rows = [
    {
      key: "index",
      label: "全部主题索引",
      hint: "42 套主题的 slug 与主色，agent 用它做检索",
      value: origin + "/r/themes/registry.json",
    },
    {
      key: "one",
      label: "单个主题",
      hint: "把 <slug> 换成上面索引里的任意一项",
      value: origin + "/r/themes/<slug>",
    },
    {
      key: "full",
      label: "全量令牌",
      hint: "所有主题的亮暗 CSS 变量，直接可粘成 :root / .dark",
      value: origin + "/llms-full.txt",
    },
    {
      key: "llms",
      label: "目录清单",
      hint: "给 agent 的第一入口，纯文本、无需工具",
      value: origin + "/llms.txt",
    },
  ];

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="flex max-h-[90dvh] flex-col overflow-hidden shadow-lg sm:w-[calc(100%-2rem)] sm:max-w-2xl">
        <div className="space-y-5 p-6 pt-0 sm:p-6">
          <ResponsiveDialogHeader className="text-left">
            <ResponsiveDialogTitle>AI 接入</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              不需要安装任何命令行工具，也不依赖 shadcn 的 MCP。把任意一条地址交给你的 AI 助手即可。
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.key} className="rounded-lg border">
                <div className="bg-muted/50 flex items-center justify-between gap-3 border-b px-4 py-2">
                  <div className="min-w-0">
                    <p className="text-foreground text-sm font-medium">{row.label}</p>
                    <p className="text-muted-foreground truncate text-xs">{row.hint}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    data-row-key={row.key}
                    onClick={() => {
                      copyToClipboard(row.value);
                      setCopiedKey(row.key);
                      setTimeout(() => setCopiedKey((k) => (k === row.key ? null : k)), 1500);
                    }}
                  >
                    {hasCopied && copiedKey === row.key ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <pre className="text-muted-foreground overflow-x-auto px-4 py-3 text-xs">
                  {row.value || "…"}
                </pre>
              </div>
            ))}
          </div>

          <p className="text-muted-foreground text-xs leading-relaxed">
            这些地址都是纯文本/JSON，用浏览器打开也能看。主题变量写进项目时，把亮暗两段分别覆盖到
            <span className="bg-muted text-foreground mx-1 rounded-md px-1">:root</span>与
            <span className="bg-muted text-foreground mx-1 rounded-md px-1">.dark</span>
            即可，不需要任何构建期工具。
          </p>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
