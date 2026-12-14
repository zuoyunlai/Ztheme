"use client";

import Github from "@/assets/github.svg";
import Google from "@/assets/google.svg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/revola";
import { PostLoginActionType } from "@/hooks/use-post-login-action";
import { authClient } from "@/lib/auth-client";
import { toChineseAuthError, toChineseAuthErrorFromUnknown } from "@/lib/auth-messages";
import { CaptchaWidget } from "@/components/captcha-widget";
import { Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: "signin" | "signup";
  postLoginActionType?: PostLoginActionType | null;
  /** 生产可在未配置邮件服务时关闭邮箱密码注册；弹窗据此隐藏注册入口。 */
  passwordSignupEnabled?: boolean;
  /** 只有服务端确实配置了 OAuth 凭据时才渲染对应按钮。 */
  googleOAuthEnabled?: boolean;
  githubOAuthEnabled?: boolean;
}

// Get contextual copy based on the post-login action
function getContextualCopy(actionType?: PostLoginActionType | null) {
  switch (actionType) {
    case "SAVE_THEME":
      return {
        title: "登录后保存",
        description: "登录即可保存主题，随时随地访问",
      };
    case "SAVE_THEME_FOR_SHARE":
      return {
        title: "登录后分享",
        description: "登录即可保存主题并分享给他人",
      };
    case "SAVE_THEME_FOR_V0":
      return {
        title: "登录后在 v0 中打开",
        description: "登录即可保存主题并在 v0 中打开",
      };
    case "AI_GENERATE_FROM_PAGE":
    case "AI_GENERATE_FROM_CHAT":
    case "AI_GENERATE_FROM_CHAT_SUGGESTION":
    case "AI_GENERATE_EDIT":
    case "AI_GENERATE_RETRY":
      return {
        title: "登录后使用 AI",
        description: "登录即可使用 AI 主题生成",
      };
    default:
      return null;
  }
}

export function AuthDialog({
  open,
  onOpenChange,
  initialMode = "signin",
  postLoginActionType,
  passwordSignupEnabled = true,
  googleOAuthEnabled = true,
  githubOAuthEnabled = true,
}: AuthDialogProps) {
  const pathname = usePathname();
  const [isSignIn, setIsSignIn] = useState(initialMode === "signin");
  const signupAllowed = passwordSignupEnabled !== false;
  // 静态页面在构建期拿不到运行时 OAuth 配置：先按服务端下发的提示渲染，
  // 弹窗打开后再向 /api/auth-config 取一次真实值，避免「生产配了 OAuth 却看不到按钮」。
  const [oauthEnabled, setOauthEnabled] = useState({
    google: googleOAuthEnabled,
    github: githubOAuthEnabled,
  });
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/auth-config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { google?: unknown; github?: unknown } | null) => {
        if (!cancelled && data) {
          setOauthEnabled({ google: Boolean(data.google), github: Boolean(data.github) });
        }
      })
      .catch(() => {
        // 保持服务端提示，不让配置探测失败影响登录
      });
    return () => {
      cancelled = true;
    };
  }, [open]);
  const socialEnabled = oauthEnabled.google || oauthEnabled.github;
  const signingIn = isSignIn || !signupAllowed;
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isGithubLoading, setIsGithubLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [inviteCode, setInviteCode] = useState("");
  const captchaRequired = Boolean(
    process.env.NEXT_PUBLIC_AUTH_CAPTCHA_PROVIDER && process.env.NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY
  );
  const inviteRequired = process.env.NEXT_PUBLIC_AUTH_INVITE_REQUIRED === "1";

  const contextualCopy = getContextualCopy(postLoginActionType);

  // 从 window.location 读查询串：useSearchParams 会强制整棵树包 Suspense 边界，
  // 而根布局一旦有边界，页面里的 notFound() 就再也给不出 404 状态码。
  const getCallbackUrl = () => {
    const baseUrl = pathname || "/editor/theme";
    const queryString = typeof window === "undefined" ? "" : window.location.search.replace(/^\?/, "");
    return queryString ? `${baseUrl}?${queryString}` : baseUrl;
  };

  useEffect(() => {
    if (open) {
      setIsSignIn(initialMode === "signin" || !signupAllowed);
    }
  }, [open, initialMode, signupAllowed]);

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: getCallbackUrl(),
      });
    } catch (error) {
      console.error("Google 登录出错：", error);
      // Handle error appropriately (e.g., show a toast notification)
    }
  };

  const handleGithubSignIn = async () => {
    setIsGithubLoading(true);
    try {
      await authClient.signIn.social({
        provider: "github",
        callbackURL: getCallbackUrl(),
      });
    } catch (error) {
      console.error("GitHub 登录出错：", error);
      // Handle error appropriately
    }
  };

  const handleEmailAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsEmailLoading(true);
    setEmailError(null);
    setEmailNotice(null);
    try {
      const callbackURL = getCallbackUrl();
      if (!signingIn && inviteRequired && !inviteCode.trim()) {
        setEmailError("请输入邀请码");
        return;
      }
      if (!signingIn && captchaRequired && !captchaToken) {
        setEmailError("请先完成人机验证");
        return;
      }
      const result = signingIn
        ? await authClient.signIn.email({ email, password, callbackURL })
        : await authClient.signUp.email(
            {
              email,
              password,
              name: name.trim() || email.split("@")[0] || email,
              callbackURL,
              ...(inviteRequired ? { inviteCode: inviteCode.trim() } : {}),
            },
            {
              headers: captchaToken ? { "x-captcha-response": captchaToken } : undefined,
            }
          );

      if (result?.error) {
        setEmailError(toChineseAuthError(result.error));
        setCaptchaToken(null);
        setCaptchaResetKey((key) => key + 1);
        return;
      }

      // 开启邮箱验证后，signUp 不会建立会话：提示查收邮件，而不是跳转。
      if (!signingIn) {
        const session = await authClient.getSession();
        if (!session.data) {
          setEmailNotice("注册成功，请查收验证邮件后再登录");
          setIsSignIn(true);
          return;
        }
      }

      onOpenChange(false);
      window.location.assign(callbackURL);
    } catch (error) {
      setEmailError(toChineseAuthErrorFromUnknown(error));
    } finally {
      setIsEmailLoading(false);
    }
  };

  const toggleMode = () => {
    if (!signupAllowed && isSignIn) return;
    setIsSignIn(!isSignIn);
    setEmailError(null);
    setEmailNotice(null);
    setCaptchaToken(null);
    setCaptchaResetKey((key) => key + 1);
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="overflow-hidden sm:max-w-100">
        <div className="space-y-4">
          <ResponsiveDialogHeader className="sm:pt-8">
            <ResponsiveDialogTitle className="text-center text-2xl font-bold">
              {contextualCopy?.title ?? (signingIn ? "欢迎回来" : "创建账号")}
            </ResponsiveDialogTitle>
            <p className="text-muted-foreground text-center">
              {contextualCopy?.description ??
                (signingIn
                  ? "登录账号以继续"
                  : "注册即可开始使用 Ztheme")}
            </p>
          </ResponsiveDialogHeader>

          <div className="space-y-6 p-6 pt-2">
            <form onSubmit={handleEmailAuth} className="space-y-3">
              {!signingIn && (
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="你的名字"
                  autoComplete="name"
                />
              )}
              {!signingIn && inviteRequired && (
                <Input
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  placeholder="邀请码"
                  autoComplete="off"
                  required
                />
              )}
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="邮箱"
                autoComplete="email"
                required
              />
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="密码（至少 8 位）"
                autoComplete={signingIn ? "current-password" : "new-password"}
                minLength={8}
                required
              />
              {!signingIn && captchaRequired && (
                <CaptchaWidget key={captchaResetKey} onToken={setCaptchaToken} />
              )}
              {emailError && <p className="text-destructive text-sm">{emailError}</p>}
              {emailNotice && <p className="text-emerald-600 text-sm">{emailNotice}</p>}
              <Button type="submit" size="lg" className="w-full" disabled={isEmailLoading}>
                {isEmailLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                {signingIn ? "登录" : "注册"}
              </Button>
            </form>

            {socialEnabled && (
              <>
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-background text-muted-foreground px-2">或使用以下方式继续</span>
                  </div>
                </div>

                <div className="space-y-3">
                  {oauthEnabled.google && (
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={handleGoogleSignIn}
                      className="hover:bg-primary/10 hover:text-foreground flex w-full items-center justify-center gap-2"
                      disabled={isGoogleLoading || isGithubLoading}
                    >
                      <Google className="h-5 w-5" />
                      <span className="font-medium">使用 Google 继续</span>
                      {isGoogleLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    </Button>
                  )}

                  {oauthEnabled.github && (
                    <Button
                      variant="outline"
                      onClick={handleGithubSignIn}
                      size="lg"
                      className="hover:bg-primary/10 hover:text-foreground flex w-full items-center justify-center gap-2"
                      disabled={isGoogleLoading || isGithubLoading}
                    >
                      <Github className="h-5 w-5" />
                      <span className="font-medium">使用 GitHub 继续</span>
                      {isGithubLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    </Button>
                  )}
                </div>
              </>
            )}

            <div className="pt-2">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background text-muted-foreground px-2">
                    {signingIn ? (signupAllowed ? "初次使用 Ztheme？" : "邮箱密码注册暂未开放") : "已有账号？"}
                  </span>
                </div>
              </div>

              <div className="mt-6 text-center">
                {signupAllowed ? (
                  <button
                    onClick={toggleMode}
                    className="text-primary focus:ring-primary text-sm font-medium hover:underline focus:ring-2 focus:ring-offset-2 focus:outline-none"
                  >
                    {isSignIn ? "创建账号" : "登录你的账号"}
                  </button>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {socialEnabled
                      ? "请使用 Google 或 GitHub 登录"
                      : "管理员尚未配置登录方式，请联系部署者"}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
