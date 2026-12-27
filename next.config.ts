import { type NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * 开发期允许访问 Next dev 资源（HMR、dev overlay）的主机。
 *
 * 只给 127.0.0.1 / localhost 不够：用局域网 IP 或 127.0.0.1 打开时，
 * Next 16 会拦 `/_next/hmr`，客户端拿不到 HMR 连接就不水合——页面能渲染，
 * 但按钮、链接、主题切换全都没反应。生产构建不使用这些允许列表。
 */
const devAllowedOrigins = (process.env.NEXT_DEV_ALLOWED_ORIGINS ??
  "localhost,127.0.0.1,[::1]")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * 报告模式 CSP（Report-Only）：先观察违规来源，再决定是否切强制。
 *
 * 现有强制 CSP 只含 frame-ancestors/object-src/base-uri/form-action；script-src
 * 若直接上线会与 Next 内联引导脚本、PostHog、Sentry 冲突。这里用 'unsafe-inline'
 * 作为基线先收集外链脚本/连接/字体来源的违规，不阻断线上功能。
 */
const REPORT_ONLY_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.posthog.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com https://fonts.googleapis.cn",
  "connect-src 'self' https://*.posthog.com https://*.sentry.io",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  allowedDevOrigins: process.env.NODE_ENV === "production" ? undefined : devAllowedOrigins,
  // next dev 默认会在仓库根生成 AGENTS.md；本仓已有自己的 agent 文档，关掉避免每次启动多一个未跟踪文件。
  agentRules: false,
  // Docker 生产镜像只带运行时所需文件（.next/standalone + static + public）
  output: "standalone",
  // 允许把构建产物写到临时目录：dev server 正在占用 .next 时也能安全跑一次 build
  distDir: process.env.NEXT_DIST_DIR || ".next",

  /**
   * 统一安全响应头。
   *
   * CSP 只放低风险的 frame-ancestors/object-src/base-uri：不引入 script-src，
   * 避免与 Next 的内联引导脚本、PostHog、Sentry 打架；点击劫持与插件对象
   * 这两类风险先关掉。HSTS 只在 HTTPS 下生效，HTTP 开发环境会被浏览器忽略。
   */
  async headers() {
    return [
      {
        /**
         * 自托管字体要跨域给嵌入件（public/live-preview.js）使用：woff2 是 CORS 受限
         * 资源，没有这个头，第三方站点上的嵌入件会静默回退到系统字体。
         * 资源本身是 OFL 授权的公开字体，不带凭据，放开 `*` 没有额外暴露。
         */
        source: "/fonts/:path*",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
      },
      {
        // 公开 registry JSON / 徽章：可被读取，但不参与搜索索引。
        source: "/r/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          // 报告模式 CSP 只在生产输出，避免开发期 HMR/websocket 噪声
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Content-Security-Policy-Report-Only", value: REPORT_ONLY_CSP }]
            : []),
        ],
      },
    ];
  },

  /**
   * PGlite 只能在 Node 运行时跑，但它内部依赖 node:fs / node:module。
   * instrumentation.ts 会被编译两份（node + edge），那个 `await import("./db/pglite")`
   * 即便有 NEXT_RUNTIME 运行期守卫，webpack 仍会把它跟到 edge bundle 里，
   * next build 于是报 UnhandledSchemeError: node:fs。
   * edge 侧根本不会执行到这段，所以直接把这两个包在 edge 目标里换成空模块。
   */
  webpack: (config, { nextRuntime }) => {
    // SVG 目前只配了 Turbopack 的 SVGR 规则。webpack 构建若不补齐同一规则，
    // `import Logo from "@/assets/logo.svg"` 会拿到文件信息对象，
    // 渲染时直接报 Element type is invalid: got object。
    config.module = config.module ?? { rules: [] };
    config.module.rules = config.module.rules ?? [];
    config.module.rules.push({
      test: /\.svg$/i,
      // App Router 下 issuer 可能是 next-app-loader 而非组件文件，不能靠 issuer 过滤；
      // 只排除 Next 处理 metadata 图标时的 ?__next_metadata__ 请求。
      resourceQuery: { not: [/__next_metadata__/] },
      use: [{ loader: "@svgr/webpack", options: { icon: true } }],
    });

    if (nextRuntime === "edge") {
      config.resolve = config.resolve ?? {};
      config.resolve.alias = {
        ...(config.resolve.alias ?? {}),
        "@electric-sql/pglite": false,
        "drizzle-orm/pglite": false,
        "drizzle-orm/pglite/migrator": false,
        // 真实 Postgres 的驱动同理：pg 依赖 node:net/node:tls，edge 侧走不到却会被跟随
        pg: false,
        "drizzle-orm/node-postgres": false,
        "drizzle-orm/node-postgres/migrator": false,
      };
    }

    return config;
  },
  turbopack: {
      rules: {
        '*.svg': {
          loaders: [
            {
              loader: '@svgr/webpack',
              options: {
                icon: true,
              },
            },
          ],
        as: '*.js',
      },
    },
  },
};

/**
 * Source Map 上传只在三件套齐全时启用。
 *
 * 关键取舍：缺任一变量就完全不包裹 withSentryConfig，构建行为与本轮之前完全一致，
 * 避免没有 Sentry 账号的环境被构建插件拖慢或直接失败。运行期 DSN 与构建期上传凭据
 * 刻意分开：只投递事件、不上传 Source Map 也是合法组合。
 */
const sentryOrg = process.env.SENTRY_ORG;
const sentryProject = process.env.SENTRY_PROJECT;
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
// 验证上传时设 SENTRY_BUILD_DEBUG=1，构建日志会输出 source map 处理与上传摘要
const sentryBuildDebug = process.env.SENTRY_BUILD_DEBUG === "1";

export default sentryOrg && sentryProject && sentryAuthToken
  ? withSentryConfig(nextConfig, {
      org: sentryOrg,
      project: sentryProject,
      authToken: sentryAuthToken,
      // 自建 / 私有 Sentry 实例的根地址；官方云留空时插件自动回退到 https://sentry.io
      sentryUrl: process.env.SENTRY_URL,
      silent: !sentryBuildDebug,
      debug: sentryBuildDebug,
      // 连同 node_modules 与 Next 内置代码的 Source Map 一起上传，
      // 依赖栈才能还原成可读源码（代价是构建期上传体积更大）
      widenClientFileUpload: true,
      /**
       * 关闭 Sentry 的构建期自动插桩（orchestrion）。
       *
       * Next 16 + Turbopack 会在 node_modules 的 .mjs 上挂
       * `@sentry/server-utils/.../webpack-loader.js`，且给的是相对路径，
       * Turbopack 从 .next/dev 解析时找不到，直接报 Build Error。
       * 本项目已用 logError 手动上报，不依赖自动包裹 server functions；
       * Source Map 上传走 sourcemaps 配置，不受这个开关影响。
       */
      buildTimeInstrumentation: false,
      sourcemaps: {
        // 上传完成后从 .next 里删掉客户端 .map，避免 Source Map 被直接公开下载；
        // 服务端 map 不删，本地排查仍可用
        deleteSourcemapsAfterUpload: true,
      },
    })
  : nextConfig;
