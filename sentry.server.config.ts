import * as Sentry from "@sentry/nextjs";

import { SENTRY_DATA_COLLECTION } from "./lib/sentry-options";

const dsn = process.env.SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  dataCollection: SENTRY_DATA_COLLECTION,
  // 性能追踪：开发全采，生产 10%；开启后 Vercel AI SDK 集成在 Node 侧自动生效
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
});
