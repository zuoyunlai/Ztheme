import { AuthDialogWrapper } from "@/components/auth-dialog-wrapper";
import { DynamicFontLoader } from "@/components/dynamic-font-loader";
import { GetProDialogWrapper } from "@/components/get-pro-dialog-wrapper";
import { PostHogInit } from "@/components/posthog-init";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeScript } from "@/components/theme-script";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getPasswordSignupPolicy } from "@/lib/auth-signup";
import { FONT_CSS_ORIGIN, LOCAL_FONT_CSS } from "@/lib/fonts-cdn";
import { QueryProvider } from "@/lib/query-client";
import { NuqsAdapter } from "nuqs/adapters/next/app";

interface RootShellProps {
  lang: "zh-CN" | "en";
  children: React.ReactNode;
}

/**
 * 中英文根布局共用的文档外壳。
 *
 * 两个 route group 各自负责 metadata 与 <html lang>，这里只放主题脚本、
 * 字体、Providers 与全局挂件，避免复制两份。
 */
export function RootShell({ lang, children }: RootShellProps) {
  // 邮箱密码注册是否可用：生产默认关闭，弹窗据此隐藏注册入口。
  const passwordSignupEnabled = getPasswordSignupPolicy().enabled;
  // 社交登录是否可用：与 lib/auth.ts 的注册条件保持一致，未配置就不渲染入口。
  const googleOAuthEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const githubOAuthEnabled = Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
  );

  return (
    // suppressHydrationWarning：ThemeScript 在 hydration 前就把主题变量写到 <html>，
    // React 会把它判成属性不匹配；该属性只豁免这个元素自身的属性对比，不影响子节点。
    <html lang={lang} suppressHydrationWarning>
      <head>
        <ThemeScript />
        <DynamicFontLoader />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
        <link
          rel="apple-touch-icon"
          href="/apple-touch-icon.png"
          type="image/png"
          sizes="180x180"
        />
        <link rel="manifest" href="/site.webmanifest" />

        {/* 本地自托管字体（空清单时无 @font-face，纯占位） */}
        <link rel="stylesheet" href={LOCAL_FONT_CSS} />
        {/* 站内中文子集（Ztheme Han）：英文站不需要，避免多下载一份 CJK 字体 CSS */}
        {lang === "zh-CN" && (
          // eslint-disable-next-line @next/next/no-css-tags -- public/ 下的生成文件，不能按模块 import
          <link rel="stylesheet" href="/fonts/zh-fonts.css" />
        )}

        {/* 未自托管家族按需走 CDN：preconnect 提前握手，链接由 ThemeScript /
            DynamicFontLoader 按当前主题注入（见 utils/fonts/google-fonts.ts）。 */}
        <link rel="preconnect" href={FONT_CSS_ORIGIN} />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <meta name="darkreader-lock" />
      </head>
      <body>
        <NuqsAdapter>
          <QueryProvider>
            <ThemeProvider defaultTheme="light">
              <TooltipProvider>
                <AuthDialogWrapper
                  passwordSignupEnabled={passwordSignupEnabled}
                  googleOAuthEnabled={googleOAuthEnabled}
                  githubOAuthEnabled={githubOAuthEnabled}
                />
                <GetProDialogWrapper />
                <Toaster />
                {children}
              </TooltipProvider>
            </ThemeProvider>
          </QueryProvider>
        </NuqsAdapter>
        <PostHogInit />
      </body>
    </html>
  );
}
