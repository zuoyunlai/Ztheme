import assert from "node:assert/strict";
import { test } from "node:test";

import { initPostHog } from "../lib/posthog";

const originalNodeEnv = process.env.NODE_ENV;
const originalKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
// Next.js 类型把 env 标成只读，测试里通过可写视图改环境
const env = process.env as Record<string, string | undefined>;

function restoreEnv() {
  if (originalNodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = originalNodeEnv;
  if (originalKey === undefined) delete env.NEXT_PUBLIC_POSTHOG_KEY;
  else env.NEXT_PUBLIC_POSTHOG_KEY = originalKey;
}

test("开发环境直接跳过：不初始化也不告警", (t) => {
  const warnings: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => {
    warnings.push(args);
  });
  env.NODE_ENV = "development";
  env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";

  try {
    initPostHog();
  } finally {
    restoreEnv();
  }

  assert.equal(warnings.length, 0);
});

test("非开发环境缺少 key 时告警并跳过初始化", (t) => {
  const warnings: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => {
    warnings.push(args);
  });
  env.NODE_ENV = "production";
  delete env.NEXT_PUBLIC_POSTHOG_KEY;

  try {
    initPostHog();
  } finally {
    restoreEnv();
  }

  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0]?.[0]), /缺少 PostHog key/);
});
