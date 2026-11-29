import assert from "node:assert/strict";
import test from "node:test";

import { clientIp, createMemoryRateLimiter, rateLimit } from "../lib/rate-limit";

test("进程内限流在窗口内封顶，并在窗口结束后重置", () => {
  let now = 1_000_000;
  const limiter = createMemoryRateLimiter(
    { limit: 2, windowSeconds: 60 },
    () => now
  );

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
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;

  const key = `no-kv-${Date.now()}-${Math.random()}`;
  const first = await rateLimit(key, { limit: 1, windowSeconds: 60 });
  const second = await rateLimit(key, { limit: 1, windowSeconds: 60 });

  assert.equal(first.success, true);
  assert.equal(second.success, false);
  assert.equal(second.limit, 1);
});

test("限流 IP 不信任 X-Forwarded-For 最左段（客户端可伪造）", () => {
  // 代理把真实地址追加在最右；左侧是客户端自己填的，不能拿来分桶
  assert.equal(
    clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })),
    "203.0.113.9"
  );
  // 有代理写入的 x-real-ip 时优先
  assert.equal(
    clientIp(new Headers({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "1.2.3.4" })),
    "198.51.100.7"
  );
  assert.equal(clientIp(new Headers()), "anonymous");
});
