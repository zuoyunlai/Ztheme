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
  assert.ok(result.warnings.some((issue) => issue.key === "UPSTASH_REDIS_REST_URL"));
});

test("Upstash Redis 标准命名与旧 KV 命名都能通过体检", () => {
  const base = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    BETTER_AUTH_SECRET: "a".repeat(40),
    NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
    GOOGLE_API_KEY: "test-key",
  };
  const warnKey = "UPSTASH_REDIS_REST_URL";

  const withStandardNames = inspectEnv({
    ...base,
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token",
  });
  assert.equal(withStandardNames.warnings.some((issue) => issue.key === warnKey), false);

  const withLegacyNames = inspectEnv({
    ...base,
    KV_REST_API_URL: "https://example.upstash.io",
    KV_REST_API_TOKEN: "token",
  });
  assert.equal(withLegacyNames.warnings.some((issue) => issue.key === warnKey), false);

  const incomplete = inspectEnv({ ...base, UPSTASH_REDIS_REST_URL: "https://example.upstash.io" });
  assert.equal(incomplete.warnings.some((issue) => issue.key === warnKey), true);
});

test("开发环境不因缺少生产密钥而报 error", () => {
  const result = inspectEnv({ NODE_ENV: "development" });

  assert.equal(result.errors.length, 0);
});

test("生产环境缺少对外地址时报 error", () => {
  const result = inspectEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    BETTER_AUTH_SECRET: "a".repeat(40),
  });

  assert.ok(result.errors.some((issue) => issue.key === "NEXT_PUBLIC_SITE_URL"));
});

test("声明了反代层数却没有可信代理网段时报 error", () => {
  const base = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://user:pass@db:5432/ztheme",
    BETTER_AUTH_SECRET: "a".repeat(40),
    NEXT_PUBLIC_SITE_URL: "https://ztheme.example.com",
  };

  const missing = inspectEnv({ ...base, TRUSTED_PROXY_HOPS: "1" });
  assert.ok(missing.errors.some((issue) => issue.key === "TRUSTED_PROXY_CIDRS"));

  const configured = inspectEnv({
    ...base,
    TRUSTED_PROXY_HOPS: "1",
    TRUSTED_PROXY_CIDRS: "127.0.0.1/32",
  });
  assert.equal(
    configured.errors.some((issue) => issue.key === "TRUSTED_PROXY_CIDRS"),
    false
  );

  // 直连部署（hops=0）不要求 CIDRS
  const direct = inspectEnv({ ...base, TRUSTED_PROXY_HOPS: "0" });
  assert.equal(
    direct.errors.some((issue) => issue.key === "TRUSTED_PROXY_CIDRS"),
    false
  );
});
