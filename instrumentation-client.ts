import * as Sentry from "@sentry/nextjs";

import { SENTRY_DATA_COLLECTION } from "./lib/sentry-options";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  dataCollection: SENTRY_DATA_COLLECTION,
});

// Next.js 15 的客户端导航钩子：只在启用 Sentry 时上报路由切换，
// 缺这个导出时 SDK 会在构建期告警并丢失客户端导航追踪。
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
