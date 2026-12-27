import assert from "node:assert/strict";
import test from "node:test";

import { enforceIpRateLimit, enforceUserRateLimit } from "../lib/route-rate-limit";

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

test("enforceIpRateLimit：取不到可信 IP 时走全局桶并支持自定义响应", async () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_PROXY_HOPS;

  try {
    const bucket = unique("route-ip-global");
    for (let i = 0; i < 2; i += 1) {
      const response = await enforceIpRateLimit(new Request("http://localhost/x"), {
        bucket,
        limit: 100,
        globalLimit: 2,
      });
      assert.equal(response, null, `第 ${i + 1} 次应放行`);
    }

    const limited = await enforceIpRateLimit(new Request("http://localhost/x"), {
      bucket,
      limit: 100,
      globalLimit: 2,
    });
    assert.ok(limited);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
    assert.equal(((await limited.json()) as { code?: string }).code, "RATE_LIMITED");
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("enforceIpRateLimit：声明可信代理后按 IP 分桶，且可自定义 429 响应", async () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";

  try {
    const bucket = unique("route-ip-trusted");
    const ip = "198.51.100.200";
    const make = () =>
      new Request("http://localhost/x", { headers: { "x-forwarded-for": ip } });

    assert.equal(await enforceIpRateLimit(make(), { bucket, limit: 1 }), null);

    const custom = await enforceIpRateLimit(make(), {
      bucket,
      limit: 1,
      onLimited: (retryAfter) =>
        Response.json({ error: "rate_limited", retryAfter }, { status: 429 }),
    });
    assert.ok(custom);
    assert.equal(custom.status, 429);
    const body = (await custom.json()) as { error?: string; retryAfter?: number };
    assert.equal(body.error, "rate_limited");
    assert.ok((body.retryAfter ?? 0) >= 1);
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("enforceUserRateLimit：按 userId 分桶且互不影响", async () => {
  const bucket = unique("route-user");
  const userA = unique("user-a");
  const userB = unique("user-b");

  assert.equal(await enforceUserRateLimit(userA, { bucket, limit: 1 }), null);
  const limited = await enforceUserRateLimit(userA, { bucket, limit: 1 });
  assert.equal(limited?.status, 429);
  // 另一个用户不受影响
  assert.equal(await enforceUserRateLimit(userB, { bucket, limit: 1 }), null);
});
