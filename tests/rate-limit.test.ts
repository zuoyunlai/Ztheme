import assert from "node:assert/strict";
import test from "node:test";

import { clientIp, createMemoryRateLimiter, rateLimit } from "../lib/rate-limit";

test("进程内限流在窗口内封顶，并在窗口结束后重置", () => {
  let now = 1_000_000;
  const limiter = createMemoryRateLimiter({ limit: 2, windowSeconds: 60 }, () => now);

  assert.equal(limiter.consume("user-a").success, true);
  assert.equal(limiter.consume("user-a").success, true);
  const denied = limiter.consume("user-a");
  assert.equal(denied.success, false);
  assert.equal(denied.remaining, 0);

  // 另一个 key 不受影响
  assert.equal(limiter.consume("user-b").success, true);

  // 窗口结束后重新计数
  now += 60_001;
  assert.equal(limiter.consume("user-a").success, true);
});

test("未配置 KV 时 rateLimit 退化为进程内限流而不是抛错", async () => {
  const keys = [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "KV_REST_API_URL",
    "KV_REST_API_TOKEN",
  ] as const;
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];

  try {
    const key = `no-kv-${Date.now()}-${Math.random()}`;
    const first = await rateLimit(key, { limit: 1, windowSeconds: 60 });
    const second = await rateLimit(key, { limit: 1, windowSeconds: 60 });

    assert.equal(first.success, true);
    assert.equal(second.success, false);
    assert.equal(second.limit, 1);
  } finally {
    for (const key of keys) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

/**
 * R-05：限流的 IP 来源必须可信。
 *
 * 改动前 clientIp 无条件信任 x-real-ip、否则取 XFF 最右段。
 * 客户端直连时这两个头完全由自己控制——轮换 header 就能每次拿到新额度，
 * 所有 IP 限流形同虚设。
 *
 * 能不能采信代理头**无法从请求本身判断**，只能由部署方声明反代层数：
 * TRUSTED_PROXY_HOPS=0（默认）表示直连、不信任任何代理头。
 */
test("默认不信任代理头：直连部署下伪造 XFF / x-real-ip 都拿不到 IP", () => {
  delete process.env.TRUSTED_PROXY_HOPS;

  // 客户端自己填的 XFF —— 直连场景下这就是伪造
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4" })), null);
  // 客户端自己填的 x-real-ip
  assert.equal(clientIp(new Headers({ "x-real-ip": "198.51.100.7" })), null);
  // 什么都没有
  assert.equal(clientIp(new Headers()), null);
});

test("声明反代层数后才采信代理头，且从右侧数", () => {
  const previous = process.env.TRUSTED_PROXY_HOPS;
  try {
    // 一层反代：最右段是反代看到的真实地址，左侧是客户端自己填的
    process.env.TRUSTED_PROXY_HOPS = "1";
    assert.equal(
      clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })),
      "203.0.113.9"
    );
    // 有反代写入的 x-real-ip 时优先
    assert.equal(
      clientIp(new Headers({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "1.2.3.4" })),
      "198.51.100.7"
    );

    // 两层反代：从右侧数第二段
    process.env.TRUSTED_PROXY_HOPS = "2";
    assert.equal(
      clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9, 198.51.100.7" })),
      "203.0.113.9"
    );

    // 跳数不够：请求没经过预期的反代层数，来源不可信 → null
    process.env.TRUSTED_PROXY_HOPS = "3";
    assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })), null);
  } finally {
    if (previous === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previous;
  }
});

test("内存限流桶有硬上限：满桶后新 key 进入溢出桶，不移除既有桶", async () => {
  const { MAX_MEMORY_RATE_LIMIT_BUCKETS } = await import("../lib/rate-limit");
  let now = 1_000_000;
  const limiter = createMemoryRateLimiter({ limit: 1, windowSeconds: 60 }, () => now);

  // 填满所有独立桶
  for (let i = 0; i < MAX_MEMORY_RATE_LIMIT_BUCKETS; i += 1) {
    assert.equal(limiter.consume(`key-${i}`).success, true, `第 ${i} 个 key 应放行`);
  }

  // 满桶后的新 key 共用溢出桶：第一个放行，第二个（即使 key 不同）被拒
  assert.equal(limiter.consume("overflow-a").success, true);
  assert.equal(limiter.consume("overflow-b").success, false);

  // 既有桶没有被移除：已经用过的 key 仍然封顶
  assert.equal(limiter.consume("key-0").success, false);

  // 窗口过期后清理旧桶，新 key 恢复独立计数
  now += 61_000;
  assert.equal(limiter.consume("fresh-a").success, true);
  assert.equal(limiter.consume("fresh-b").success, true);
});
