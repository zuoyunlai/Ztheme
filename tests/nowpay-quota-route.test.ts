import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { NOWPAY_METHODS, setNowpayGatewayForTests } from "../lib/nowpay/gateway";

/**
 * GET /api/payments/nowpay/quota 的 handler 级契约：
 * - 成功结果短缓存（10 秒内重复请求只打一次上游）；
 * - 失败结果不缓存，下一次仍会重新查询；
 * - 按用户限流：第 31 次请求返回 429。
 */
test("nowpay quota 路由：短缓存、失败不缓存、按用户限流", async (t) => {
  const saved = {
    id: process.env.ALIPAY_APP_ID,
    key: process.env.ALIPAY_PRIVATE_KEY,
    pub: process.env.ALIPAY_PUBLIC_KEY,
    secret: process.env.BETTER_AUTH_SECRET,
  };
  process.env.ALIPAY_APP_ID = "test-app-id";
  process.env.ALIPAY_PRIVATE_KEY = "test-private-key";
  process.env.ALIPAY_PUBLIC_KEY = "nowpay-quota-route-public-key";
  process.env.BETTER_AUTH_SECRET = "nowpay-quota-route-test-secret-0123456789abcdef";

  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    setNowpayGatewayForTests(null);
    resetDbForTests(null);
    await client.close();
    for (const [key, value] of [
      ["ALIPAY_APP_ID", saved.id],
      ["ALIPAY_PRIVATE_KEY", saved.key],
      ["ALIPAY_PUBLIC_KEY", saved.pub],
      ["BETTER_AUTH_SECRET", saved.secret],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const { auth } = await import("../lib/auth");
  const email = `quota-route-${Date.now()}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { name: "quota-route", email, password: "quota-route-test-password" },
    asResponse: true,
  });
  assert.equal(signUp.status, 200);
  const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  let upstreamCalls = 0;
  let shouldFail = true;
  setNowpayGatewayForTests({
    async call(method) {
      if (method !== NOWPAY_METHODS.quotaQuery) return { code: "10000" };
      upstreamCalls += 1;
      if (shouldFail) return { transportError: "Error" };
      return {
        code: "10000",
        quotaUnit: "POINT",
        total: 100,
        used: 10,
        remaining: 90,
        asOfTime: "2026-12-27 10:00:00",
      };
    },
  });

  const { GET } = await import("../app/api/payments/nowpay/quota/route");
  const request = () =>
    new NextRequest("http://localhost/api/payments/nowpay/quota", {
      headers: { cookie },
    });

  // 失败不缓存：两次请求都打到上游
  const failed = await GET(request());
  assert.equal(failed.status, 502);
  const failedAgain = await GET(request());
  assert.equal(failedAgain.status, 502);
  assert.equal(upstreamCalls, 2);

  // 成功短缓存：连续两次只打一次上游
  shouldFail = false;
  const ok = await GET(request());
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as { quota: { remaining: number } }).quota.remaining, 90);
  const cached = await GET(request());
  assert.equal(cached.status, 200);
  assert.equal(upstreamCalls, 3);

  // 按用户限流：本用户此前已用掉 4 次额度，再打 26 次后第 31 次返回 429
  let lastStatus = 0;
  for (let i = 0; i < 27; i += 1) {
    const response = await GET(request());
    lastStatus = response.status;
  }
  assert.equal(lastStatus, 429);
});
