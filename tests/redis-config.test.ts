import assert from "node:assert/strict";
import test from "node:test";

import { getRedis, getUpstashRedisConfig, hasUpstashRedisConfig } from "../lib/redis";

test("Upstash 配置优先读取 UPSTASH_REDIS_REST_*，并回退到 KV_REST_API_*", () => {
  assert.deepEqual(
    getUpstashRedisConfig({
      UPSTASH_REDIS_REST_URL: "https://standard.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "standard-token",
      KV_REST_API_URL: "https://legacy.upstash.io",
      KV_REST_API_TOKEN: "legacy-token",
    }),
    { url: "https://standard.upstash.io", token: "standard-token" }
  );

  assert.deepEqual(
    getUpstashRedisConfig({
      KV_REST_API_URL: "https://legacy.upstash.io",
      KV_REST_API_TOKEN: "legacy-token",
    }),
    { url: "https://legacy.upstash.io", token: "legacy-token" }
  );

  assert.equal(getUpstashRedisConfig({}), null);
  assert.equal(
    getUpstashRedisConfig({ UPSTASH_REDIS_REST_URL: "https://only-url.upstash.io" }),
    null
  );
  assert.equal(hasUpstashRedisConfig({}), false);
  assert.equal(
    hasUpstashRedisConfig({
      UPSTASH_REDIS_REST_URL: "https://standard.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "standard-token",
    }),
    true
  );
});

test("getRedis 未配置时抛出明确错误", () => {
  assert.throws(() => getRedis({}), /未配置 Upstash Redis/);
});

test("getRedis 对同一配置复用实例，配置变化时重建", () => {
  const first = getRedis({
    UPSTASH_REDIS_REST_URL: "https://first.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token-1",
  });
  const same = getRedis({
    UPSTASH_REDIS_REST_URL: "https://first.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token-1",
  });
  assert.equal(same, first);

  const changed = getRedis({
    UPSTASH_REDIS_REST_URL: "https://second.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token-2",
  });
  assert.notEqual(changed, first);
});
