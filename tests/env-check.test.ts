import assert from "node:assert/strict";
import test from "node:test";

import { inspectEnv } from "../lib/env";

test("生产环境缺少数据库与密钥时报 error", () => {
  const result = inspectEnv({ NODE_ENV: "production" });

  assert.ok(result.errors.some((issue) => issue.key === "DATABASE_URL"));
  assert.ok(result.errors.some((issue) => issue.key === "BETTER_AUTH_SECRET"));
});

test("生产环境仍使用 pglite 时报 error", () => {
  const result = inspectEnv({
    NODE_ENV: "production",
    DATABASE_URL: "pglite:./.pglite",
    BETTER_AUTH_SECRET: "a".repeat(40),
  });

  assert.ok(
    result.errors.some(
      (issue) => issue.key === "DATABASE_URL" && issue.message.includes("Postgres")
    )
  );
});

test("可选项缺失只产生 warning，不阻止启动", () => {
  const result = inspectEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    BETTER_AUTH_SECRET: "a".repeat(40),
    NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
    GOOGLE_API_KEY: "test-key",
  });

  assert.equal(result.errors.length, 0);
  assert.ok(result.warnings.some((issue) => issue.key.startsWith("KV_")));
});

test("开发环境不因缺少生产密钥而报 error", () => {
  const result = inspectEnv({ NODE_ENV: "development" });

  assert.equal(result.errors.length, 0);
});

test("强 AUTH_SECRET + 占位 BETTER_AUTH_SECRET 仍报会话密钥 error", () => {
  const result = inspectEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    AUTH_SECRET: "a".repeat(40),
    BETTER_AUTH_SECRET: "YOUR_BETTER_AUTH_SECRET",
    NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
  });

  assert.ok(result.errors.some((issue) => issue.key === "BETTER_AUTH_SECRET"));
});

test("生产环境 BETTER_AUTH_URL 指向 localhost 时报 error", () => {
  const result = inspectEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    BETTER_AUTH_SECRET: "a".repeat(40),
    BETTER_AUTH_URL: "http://localhost:3001",
    NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
  });

  assert.ok(result.errors.some((issue) => issue.key === "BETTER_AUTH_URL"));
});
