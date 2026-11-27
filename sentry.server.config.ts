import * as Sentry from "@sentry/nextjs";

import { SENTRY_DATA_COLLECTION } from "./lib/sentry-options";

const dsn = process.env.SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  dataCollection: SENTRY_DATA_COLLECTION,
});
