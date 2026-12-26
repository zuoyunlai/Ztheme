"use client";

import Github from "@/assets/github.svg";
import Google from "@/assets/google.svg";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { Loader2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

const SCOPE_LABELS: Record<string, string> = {
  "themes:read": "读取你保存的主题",
  "themes:write": "创建与修改你账号下的主题（写入前会做对比度校验）",
  "profile:read": "读取你的资料（名称、邮箱）",
  "ai:use": "使用你的 AI 额度生成主题（先扣免费次数，用完后扣积分）",
};

const HIDDEN_PARAM_KEYS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "scope",
  "state",
  "code_challenge",
  "code_challenge_method",
] as const;

export default function OAuthAuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="bg-background flex min-h-svh items-center justify-center">
          <Loader2 className="text-muted-foreground h-5 w-5 animate-spin" />
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}

function AuthorizeContent() {
  const searchParams = useSearchParams();
  const { data: session, isPending } = authClient.useSession();

  const [loadingProvider, setLoadingProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appName, setAppName] = useState<string | null>(null);

  const clientId = searchParams.get("client_id");
  const scopes =
    searchParams
      .get("scope")
      ?.split(/[\s,]+/)
      .filter(Boolean) ?? [];

  useEffect(() => {
    if (!clientId) {
      setError("缺少 client_id 参数");
      return;
    }

    fetch(`/api/oauth/app-info?client_id=${encodeURIComponent(clientId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) {
          setError(data.error_description ?? "无效的应用");
        } else {
          setAppName(data.name);
        }
      })
      .catch(() => setError("应用校验失败"));
  }, [clientId]);

  const callbackURL = `/oauth/authorize?${searchParams.toString()}`;

  const handleSignIn = async (provider: "google" | "github") => {
    setLoadingProvider(provider);
    try {
      await authClient.signIn.social({ provider, callbackURL });
    } catch {
      setLoadingProvider(null);
    }
  };

  const isLoading = loadingProvider !== null;

  if (error) {
    return (
      <div className="bg-background flex min-h-svh items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="border-destructive/20 bg-destructive/5 text-destructive rounded-md border-[length:var(--border-width)] px-4 py-3 text-sm">
            {error}
          </div>
        </div>
      </div>
    );
  }

  if (isPending || !appName) {
    return (
      <div className="bg-background flex min-h-svh items-center justify-center">
        <Loader2 className="text-muted-foreground h-5 w-5 animate-spin" />
      </div>
    );
  }

  const scopeList = scopes.length > 0 && (
    <div className="mt-6 border-t-[length:var(--border-width)] pt-4">
      <p className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
        请求的权限
      </p>
      <ul className="text-muted-foreground space-y-1.5 text-sm">
        {scopes.map((scope) => (
          <li key={scope}>{SCOPE_LABELS[scope] ?? scope}</li>
        ))}
      </ul>
    </div>
  );

  // 未登录：先登录，登录成功回到本页再展示同意按钮
  if (!session) {
    return (
      <div className="bg-background flex min-h-svh items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <p className="text-muted-foreground text-sm">登录以授权</p>
            <h1 className="text-foreground mt-1 text-lg font-semibold">{appName}</h1>
          </div>

          <div className="space-y-3">
            <Button
              variant="outline"
              onClick={() => handleSignIn("google")}
              className="h-10 w-full justify-center gap-2"
              disabled={isLoading}
            >
              <Google className="h-4 w-4" />
              使用 Google 继续
              {loadingProvider === "google" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </Button>

            <Button
              variant="outline"
              onClick={() => handleSignIn("github")}
              className="h-10 w-full justify-center gap-2"
              disabled={isLoading}
            >
              <Github className="h-4 w-4" />
              使用 GitHub 继续
              {loadingProvider === "github" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </Button>
          </div>

          {scopeList}
        </div>
      </div>
    );
  }

  // 已登录：必须显式点「授权」才会签发 code；服务端 POST 校验会话与同源
  return (
    <div className="bg-background flex min-h-svh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-muted-foreground text-sm">授权</p>
          <h1 className="text-foreground mt-1 text-lg font-semibold">{appName}</h1>
        </div>

        <p className="text-muted-foreground text-sm">授权后，{appName} 将获得以下权限：</p>
        {scopeList}

        <form method="POST" action="/api/oauth/authorize" className="mt-8 space-y-3">
          {HIDDEN_PARAM_KEYS.map((key) => {
            const value = searchParams.get(key);
            return value ? <input key={key} type="hidden" name={key} value={value} /> : null;
          })}

          <button
            type="submit"
            name="decision"
            value="approve"
            className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-10 w-full items-center justify-center rounded-md text-sm font-medium transition-colors"
          >
            授权
          </button>
          <button
            type="submit"
            name="decision"
            value="deny"
            className="border-input bg-background text-foreground hover:bg-accent inline-flex h-10 w-full items-center justify-center rounded-md border-[length:var(--border-width)] text-sm font-medium transition-colors"
          >
            拒绝
          </button>
        </form>

        <p className="text-muted-foreground/60 mt-6 text-center text-xs">
          你可以随时在账号设置中撤销授权。
        </p>
      </div>
    </div>
  );
}
