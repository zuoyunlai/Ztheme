import { Button } from "@/components/ui/button";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/revola";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useEditorStore } from "@/store/editor-store";
import { formatDate } from "@/utils/format-date";
import { siteOrigin, usablePresetSlug } from "@/utils/theme-url";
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
  // 当前正在编辑的预设：有了它，「单个主题」就能直接给出真实地址，不用让 agent 去索引里猜
  const currentPreset = useEditorStore((state) => state.themeState.preset);
  // 主题数量不写死：直接读公开索引，加预设/发布主题后这里自然跟着变
  const [publicCount, setPublicCount] = useState<number | null>(null);
  // 只有真正存在于公开索引里的预设才配出现在地址里：preset 可能是 "default" 或未发布的草稿，
  // 直接拼进 URL 会给出一个 404（实测 /r/themes/default、/rules、/card 全是 404）
  const [publicSlugs, setPublicSlugs] = useState<Set<string> | null>(null);
  const [privateUrl, setPrivateUrl] = useState<string | null>(null);
  const [longToken, setLongToken] = useState<string | null>(null);
  const [privateError, setPrivateError] = useState<string | null>(null);
  const [privateLoading, setPrivateLoading] = useState(false);
  // 已签发的长期令牌（只列元数据，明文只在生成时出现一次）
  const [tokens, setTokens] = useState<
    {
      id: string;
      label?: string | null;
      createdAt: string;
      lastUsedAt?: string | null;
      revokedAt?: string | null;
    }[]
  >([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadTokens = async () => {
    const res = await fetch("/api/theme-access/tokens", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    // 接口按 userId 全量返回（含已撤销），列表只展示仍然有效的那些
    setTokens(
      Array.isArray(data.items)
        ? data.items.filter((t: { revokedAt?: string | null }) => !t.revokedAt)
        : []
    );
  };

  const handleRevokeToken = async (id: string) => {
    setRevokingId(id);
    try {
      await fetch(`/api/theme-access/tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadTokens();
    } finally {
      setRevokingId(null);
    }
  };

  useEffect(() => {
    setOrigin(siteOrigin());
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    // 轻量索引优先：这里只需要总数与挑几套示例，不需要 294KB 的完整 cssVars
    fetch("/r/themes/index.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const items = Array.isArray(data.items) ? data.items : [];
        setPublicCount(items.length);
        setPublicSlugs(new Set(items.map((it: { slug?: string }) => String(it.slug ?? "")).filter(Boolean)));
      })
      .catch(() => {
        // 拿不到就退回不带数字的文案，不阻塞弹窗
      });

    void loadTokens();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handlePrivateLink = async () => {
    setPrivateLoading(true);
    setPrivateError(null);
    try {
      const res = await fetch("/api/theme-access", { method: "POST" });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setPrivateError(typeof data.error === "string" ? data.error : "生成失败，请稍后再试");
        return;
      }

      setPrivateUrl(typeof data.indexUrl === "string" ? data.indexUrl : null);
    } catch {
      setPrivateError("生成失败，请检查网络后重试");
    } finally {
      setPrivateLoading(false);
    }
  };

  const handleLongToken = async () => {
    setPrivateLoading(true);
    setPrivateError(null);
    try {
      const res = await fetch("/api/theme-access?kind=long", { method: "POST" });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setPrivateError(typeof data.error === "string" ? data.error : "生成失败，请稍后再试");
        return;
      }

      setLongToken(typeof data.token === "string" ? data.token : null);
    } catch {
      setPrivateError("生成失败，请检查网络后重试");
    } finally {
      setPrivateLoading(false);
    }
  };

  // 索引没加载完、或当前预设不在公开索引里时，一律用 <slug> 占位而不是给一个点开就 404 的地址
  const usablePreset = usablePresetSlug(currentPreset, publicSlugs);

  const rows = [
    {
      key: "index",
      label: "轻量主题索引",
      hint:
        publicCount !== null
          ? `${publicCount} 套主题的 slug / 主色 / 定位，< 8KB；要完整 cssVars 时用 /r/themes/registry.json`
          : "所有公开主题的 slug / 主色 / 定位，< 8KB；完整 cssVars 在 registry.json",
      value: origin + "/r/themes/index.json",
    },
    {
      key: "one",
      label: usablePreset ? `当前主题（${usablePreset}）` : "单个主题",
      hint: usablePreset
        ? "已填入你当前正在编辑的预设，可直接复制"
        : "把 <slug> 换成上面索引里的任意一项（default 与未保存的草稿没有独立地址）",
      value: usablePreset ? origin + "/r/themes/" + usablePreset : origin + "/r/themes/<slug>",
    },
    {
      key: "rules",
      label: usablePreset ? `用法规则（${usablePreset}）` : "用法规则",
      hint: "constraints 里 level=hard 是脚本可复算的断言，advisory 只是建议——别把两者混着读",
      value: usablePreset ? origin + "/r/themes/" + usablePreset + "/rules" : origin + "/r/themes/<slug>/rules",
    },
    {
      key: "card",
      label: "规格卡（一页 Markdown）",
      hint: "定位 + 令牌 + 两级约束 + 用法，agent 一次请求就够，不必拼三个端点",
      value: usablePreset ? origin + "/r/themes/" + usablePreset + "/card" : origin + "/r/themes/<slug>/card",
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
              <span className="mt-1 block">
                这些地址只包含内置预设与已发布到社区的主题；你未发布的私有主题不在其中。
              </span>
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.key} className="rounded-lg border-[length:var(--border-width)]">
                <div className="bg-muted/50 flex items-center justify-between gap-3 border-b-[length:var(--border-width)] px-4 py-2">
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
                      void copyToClipboard(row.value);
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

          <div className="rounded-lg border-[length:var(--border-width)] border-dashed">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-foreground text-sm font-medium">私有主题（仅本人）</p>
                <p className="text-muted-foreground text-xs">
                  生成一条 1 小时的只读链接，只列出你自己的主题。别公开分享这条地址。
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" disabled={privateLoading} onClick={handlePrivateLink}>
                  {privateUrl ? "重新生成链接" : "生成链接"}
                </Button>
                <Button size="sm" variant="ghost" disabled={privateLoading} onClick={handleLongToken}>
                  {longToken ? "重新生成令牌" : "长期令牌"}
                </Button>
              </div>
            </div>

            {tokens.length ? (
              <div className="space-y-2 border-t-[length:var(--border-width)] px-4 py-3">
                <p className="text-muted-foreground text-xs">
                  已签发的长期令牌（{tokens.length} 条）——撤销后立即失效，无法恢复：
                </p>
                <ul className="divide-border divide-y-[length:var(--border-width)]">
                  {tokens.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 py-1.5">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs">
                          {t.label ? `${t.label} · ` : ""}
                          {t.id.slice(0, 10)}…
                        </p>
                        <p className="text-muted-foreground text-xs">
                          创建 {formatDate(t.createdAt)}
                          {t.lastUsedAt
                            ? ` · 最近使用 ${formatDate(t.lastUsedAt)}`
                            : " · 从未使用"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={revokingId === t.id}
                        onClick={() => handleRevokeToken(t.id)}
                      >
                        撤销
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {privateError ? (
              <p className="text-destructive px-4 pb-3 text-xs">{privateError}</p>
            ) : null}

            {longToken ? (
              <div className="space-y-2 border-t-[length:var(--border-width)] px-4 py-3">
                <p className="text-muted-foreground text-xs">
 长期令牌只放请求头（90 天）：<code className="bg-muted rounded-xs px-1">Authorization: Bearer &lt;token&gt;</code>
                  ，不要贴进 URL。轮换 AUTH_SECRET 会让全部令牌失效。
                </p>
                <div className="flex items-center gap-2">
                  <pre className="text-muted-foreground min-w-0 flex-1 overflow-x-auto text-xs">{longToken}</pre>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                    data-row-key="long"
                    onClick={() => {
                      void copyToClipboard(longToken);
                      setCopiedKey("long");
                      setTimeout(() => setCopiedKey((k) => (k === "long" ? null : k)), 1500);
                    }}
                  >
                    {hasCopied && copiedKey === "long" ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            ) : null}

            {privateUrl ? (
              <div className="flex items-center gap-2 px-4 pb-3">
                <pre className="text-muted-foreground min-w-0 flex-1 overflow-x-auto text-xs">{privateUrl}</pre>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0"
                  data-row-key="private"
                  onClick={() => {
                    void copyToClipboard(privateUrl);
                    setCopiedKey("private");
                    setTimeout(() => setCopiedKey((k) => (k === "private" ? null : k)), 1500);
                  }}
                >
                  {hasCopied && copiedKey === "private" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            ) : null}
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
