import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import {
  authSubPath,
  enforceAuthRateLimit,
  resolveAuthRateLimitRule,
} from "../lib/auth-rate-limit";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@example.com`;
}

function signInRequest(email: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ email, password: "wrong-password" }),
  });
}

test("authSubPath / resolveAuthRateLimitRule 只匹配敏感认证端点", () => {
  assert.equal(authSubPath("/api/auth/sign-in/email"), "/sign-in/email");
  assert.equal(authSubPath("/api/auth/"), "/");
  assert.equal(authSubPath("/api/oauth/token"), null);

  assert.equal(resolveAuthRateLimitRule("/api/auth/sign-in/email")?.rule.id, "sign-in");
  assert.equal(resolveAuthRateLimitRule("/api/auth/change-password")?.rule.id, "change-password");
  assert.equal(
    resolveAuthRateLimitRule("/api/auth/request-password-reset")?.rule.id,
    "email-send"
  );
  // 非敏感端点（读会话等）不受影响
  assert.equal(resolveAuthRateLimitRule("/api/auth/get-session"), null);
  assert.equal(resolveAuthRateLimitRule("/api/auth/sign-out"), null);
});

test("未配置可信代理时：按邮箱分桶，伪造 XFF 无法换到新额度", async () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_PROXY_HOPS;

  try {
    const email = uniqueEmail("signin");
    for (let i = 0; i < 10; i += 1) {
      const { response } = await enforceAuthRateLimit(
        signInRequest(email, { "x-forwarded-for": `203.0.113.${i + 1}` })
      );
      assert.equal(response, null, `第 ${i + 1} 次应放行`);
    }

    const { response: limited } = await enforceAuthRateLimit(signInRequest(email));
    assert.ok(limited);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
    const body = (await limited.json()) as { code?: string };
    assert.equal(body.code, "RATE_LIMITED");

    // 同一邮箱的不同大小写 / 首尾空格仍命中同一个桶
    const { response: sameUser } = await enforceAuthRateLimit(
      signInRequest(`  ${email.toUpperCase()}  `)
    );
    assert.equal(sameUser?.status, 429);

    // 其他邮箱不受影响
    const { response: other } = await enforceAuthRateLimit(signInRequest(uniqueEmail("other")));
    assert.equal(other, null);
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("表单编码请求体同样按邮箱分桶，不能绕过限流", async () => {
  const email = uniqueEmail("form");
  const body = new URLSearchParams({ email, password: "x" }).toString();
  const request = () =>
    new Request("http://localhost/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });

  for (let i = 0; i < 10; i += 1) {
    const { response } = await enforceAuthRateLimit(request());
    assert.equal(response, null, `第 ${i + 1} 次应放行`);
  }
  const { response: limited } = await enforceAuthRateLimit(request());
  assert.equal(limited?.status, 429);
});

test("超大请求体不挂起且不能绕过限流：直接 413，超量后 429", async () => {
  const email = uniqueEmail("oversized");
  const big = JSON.stringify({
    email,
    password: "x",
    pad: "p".repeat(20000),
  });
  const request = () =>
    new Request("http://localhost/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: big,
    });

  let firstStatus = 0;
  let saw429 = false;
  for (let i = 0; i < 12; i += 1) {
    const { response } = await enforceAuthRateLimit(request());
    if (i === 0) firstStatus = response?.status ?? 0;
    if (response?.status === 429) saw429 = true;
  }
  assert.equal(firstStatus, 413);
  assert.equal(saw429, true, "超大请求体耗尽 anon 桶后应返回 429");
});

test("注册 / 重置密码按各自阈值限流；GET 与非敏感路径不计入", async () => {
  const email = uniqueEmail("signup");
  for (let i = 0; i < 5; i += 1) {
    const { response } = await enforceAuthRateLimit(
      new Request("http://localhost/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "x" }),
      })
    );
    assert.equal(response, null, `注册第 ${i + 1} 次应放行`);
  }
  const { response: signUpLimited } = await enforceAuthRateLimit(
    new Request("http://localhost/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "x" }),
    })
  );
  assert.equal(signUpLimited?.status, 429);

  const resetEmail = uniqueEmail("reset");
  const resetRequest = () =>
    new Request("http://localhost/api/auth/request-password-reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: resetEmail }),
    });
  for (let i = 0; i < 3; i += 1) {
    assert.equal((await enforceAuthRateLimit(resetRequest())).response, null);
  }
  assert.equal((await enforceAuthRateLimit(resetRequest())).response?.status, 429);

  // GET 与非敏感路径不消耗额度
  assert.equal(
    (
      await enforceAuthRateLimit(
        new Request("http://localhost/api/auth/sign-in/email", { method: "GET" })
      )
    ).response,
    null
  );
  assert.equal(
    (
      await enforceAuthRateLimit(
        new Request("http://localhost/api/auth/get-session", { method: "POST" })
      )
    ).response,
    null
  );
});

test("无邮箱标识的请求（如 /sign-in/social）不建全站共享桶", async () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_PROXY_HOPS;

  try {
    for (let i = 0; i < 20; i += 1) {
      const { response } = await enforceAuthRateLimit(
        new Request("http://localhost/api/auth/sign-in/social", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ provider: "google", callbackURL: "/" }),
        })
      );
      assert.equal(response, null, `第 ${i + 1} 次应放行`);
    }
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("声明可信代理后叠加 IP 维度", async () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";

  try {
    const ip = "198.51.100.77";
    for (let i = 0; i < 30; i += 1) {
      const { response } = await enforceAuthRateLimit(
        signInRequest(uniqueEmail("ipdim"), { "x-forwarded-for": ip })
      );
      assert.equal(response, null, `第 ${i + 1} 次应放行`);
    }
    // 第 31 次即使换一个全新邮箱，也会撞上同一 IP 桶
    const { response: limited } = await enforceAuthRateLimit(
      signInRequest(uniqueEmail("ipdim"), { "x-forwarded-for": ip })
    );
    assert.equal(limited?.status, 429);
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("认证路由接入限流：第 6 次改邮箱请求返回 429，超大请求体快速 413", async (t) => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  const previousCidrs = process.env.TRUSTED_PROXY_CIDRS;
  delete process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_PROXY_CIDRS;

  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
  process.env.AUTH_SECRET = "auth-rate-limit-route-test-secret-with-enough-length";

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
    if (previousCidrs === undefined) delete process.env.TRUSTED_PROXY_CIDRS;
    else process.env.TRUSTED_PROXY_CIDRS = previousCidrs;
  });

  const { POST } = await import("../app/api/auth/[...all]/route");
  const email = uniqueEmail("route");
  const makeRequest = () =>
    new Request("http://localhost/api/auth/change-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ newEmail: email }),
    });

  const statuses: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const response = await POST(makeRequest());
    statuses.push(response.status);
  }

  assert.deepEqual(statuses.slice(0, 5).filter((status) => status === 429), []);
  assert.equal(statuses[5], 429);

  // 超大请求体不应挂起，也不该被转发给 handler
  const oversized = await POST(
    new Request("http://localhost/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "x", pad: "p".repeat(20000) }),
    })
  );
  assert.equal(oversized.status, 413);
});
