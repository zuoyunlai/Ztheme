import { AuthDialogWrapper } from "@/components/auth-dialog-wrapper";
import { DynamicFontLoader } from "@/components/dynamic-font-loader";
import { GetProDialogWrapper } from "@/components/get-pro-dialog-wrapper";
import { PostHogInit } from "@/components/posthog-init";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeScript } from "@/components/theme-script";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SITE_NAME, SITE_URL, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/site";
import { SITE_ROBOTS, verificationMetadata } from "@/lib/seo";
import { FONT_CSS_ORIGIN, LOCAL_FONT_CSS } from "@/lib/fonts-cdn";
import { getPasswordSignupPolicy } from "@/lib/auth-signup";
import { QueryProvider } from "@/lib/query-client";
import type { Metadata, Viewport } from "next";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import "./globals.css";


export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords:
    "design system editor, theme editor, theme generator, tailwind theme, css variables, design tokens, shadcn, ui, components, react, tailwind, visual editor, web development, frontend, UI components, React components, Tailwind CSS, shadcn/ui themes",
  authors: [{ name: SITE_NAME }],
  // 不显式设置 images：由 app/opengraph-image.tsx 约定文件自动生成 /opengraph-image，
  // 文案取自 lib/site，改文案后分享卡片自动同步。
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "/",
    siteName: SITE_NAME,
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: SITE_ROBOTS,
  verification: verificationMetadata(process.env),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1.0,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // 邮箱密码注册是否可用：生产默认关闭，弹窗据此隐藏注册入口。
  const passwordSignupEnabled = getPasswordSignupPolicy().enabled;
  // suppressHydrationWarning：ThemeScript 在 hydration 前就把主题变量写到 <html>，
  // React 会把它判成属性不匹配；该属性只豁免这个元素自身的属性对比，不影响子节点。
  return (
    <html lang="zh-CN" suppressHydrationWarning>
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
        {/* 站内中文子集（Ztheme Han）：覆盖界面与预设名用到的字形，子集外回退系统中文栈 */}
        {/* eslint-disable-next-line @next/next/no-css-tags -- public/ 下的生成文件，不能按模块 import */}
        <link rel="stylesheet" href="/fonts/zh-fonts.css" />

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
                <AuthDialogWrapper passwordSignupEnabled={passwordSignupEnabled} />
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
