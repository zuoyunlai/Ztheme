/**
 * 外部站点接入 live-preview 的代码片段。
 *
 * 抽出来是为了能被单测直接断言（每个片段都必须带上同一个脚本 URL），
 * 而不是散在 671 行的预览组件里、只能靠肉眼核对五种用法有没有漏。
 *
 * 脚本要从本站下发（外部站点引用它才能被本站编辑器的 iframe 协议接管）。
 * NEXT_PUBLIC_ 前缀保证服务端与客户端拿到同一个值，避免 hydration 不一致。
 */
const SCRIPT_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3001";

export const PREVIEW_SCRIPT_URL = `${SCRIPT_ORIGIN}/live-preview.min.js`;

export type PreviewSnippetSet = {
  html: string;
  nextApp: string;
  nextPages: string;
  vite: string;
  remix: string;
};

export function createPreviewSnippets(scriptUrl = PREVIEW_SCRIPT_URL): PreviewSnippetSet {
  return {
    html: `<!-- Add inside <head> -->\n<script src="${scriptUrl}"></script>`,

    nextApp: `// app/layout.tsx\nexport default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head>
        <script
          async
          crossOrigin="anonymous"
          src="${scriptUrl}"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}`,

    nextPages: `// pages/_document.tsx\n
import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <script
          async
          crossOrigin="anonymous"
          src="${scriptUrl}"
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}`,

    vite: `<!-- index.html -->\n<!doctype html>
<html lang="en">
  <head>
    <script
      crossOrigin="anonymous"
      src="${scriptUrl}"
    />
  </head>
  <body>
    <!-- ... -->
  </body>
</html>`,

    remix: `// app/root.tsx\nimport { Links, Meta, Outlet, Scripts } from "@remix-run/react";

export default function App() {
  return (
    <html>
      <head>
        <link
          rel="icon"
          href="data:image/x-icon;base64,AA"
        />
        <Meta />
        <script
          crossOrigin="anonymous"
          src="${scriptUrl}"
        />
        <Links />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}`,
  };
}

export const PREVIEW_SNIPPETS = createPreviewSnippets();
