import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

function formBody(values: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}

let client: PGlite;
let database: ReturnType<typeof drizzle>;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  process.env.AUTH_SECRET = "oauth-failure-limit-test-secret-with-enough-length";
});

after(async () => {
  resetDbForTests(null);
  await client.close();
});

test("OAuth token 端点按来源限流", async () => {
  const { POST } = await import("../app/api/oauth/token/route");
  const ip = "198.51.100.23";
  let lastStatus = 0;

  // 声明一层反代，按 IP 分桶。不声明时取不到可信 IP，且请求没带
  // client_id 会直接 503（失败关闭，见 lib/oauth.ts），这里测的是正常桶。
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";

  try {
    for (let i = 0; i < 121; i += 1) {
      const response = await POST(
        new NextRequest("http://localhost/api/oauth/token", {
          method: "POST",
          headers: { "x-forwarded-for": ip },
          body: formBody({ grant_type: "password" }),
        })
      );
      lastStatus = response.status;
    }
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }

  assert.equal(lastStatus, 429);
});

test("OAuth authorize POST 按来源限流", async () => {
  const { POST } = await import("../app/api/oauth/authorize/route");
  const ip = "198.51.100.24";
  let lastStatus = 0;

  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";

  try {
    for (let i = 0; i < 61; i += 1) {
      const response = await POST(
        new NextRequest("http://localhost/api/oauth/authorize", {
          method: "POST",
          headers: {
            "x-forwarded-for": ip,
            // 同意动作要求本站 Origin（CSRF 防线）；限流在它之前先计数
            origin: "http://localhost",
          },
          body: formBody({}),
        })
      );
      lastStatus = response.status;
    }
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }

  assert.equal(lastStatus, 429);
});

/**
 * R-04：认证失败要走**失败专用限流**。
 *
 * 放大器的本质是：client_id 半公开（出现在授权链接里），攻击者拿它反复提交
 * 错误 client_secret，服务端每次都跑一遍 cost=10 的 bcrypt（~60-100ms CPU）。
 * 通用请求限流对所有请求计数，成功兑换也占额度——真正要拦的是**失败**。
 */
test("连续错误 secret 触发失败限流 429", async () => {
  const { oauthApp } = await import("../db/schema");
  const bcrypt = (await import("bcryptjs")).default;

  // 声明一层反代，让限流按 IP 分桶——否则既没有 IP 也没有 client_id
  // 时会直接 503，走不到认证失败那条路径。
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";

  const now = new Date();
  await database.insert(oauthApp).values({
    id: "app-for-failure-test",
    name: "失败限流测试应用",
    clientId: "client-failure-test",
    clientSecretHash: await bcrypt.hash("the-real-secret", 10),
    redirectUris: ["http://localhost/callback"],
    scopes: ["themes:read"],
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  const { POST } = await import("../app/api/oauth/token/route");

  const statuses: number[] = [];
  try {
    for (let i = 0; i < 12; i += 1) {
      const response = await POST(
        new NextRequest("http://localhost/api/oauth/token", {
          method: "POST",
          headers: { "x-forwarded-for": "198.51.100.99" },
          body: formBody({
            grant_type: "authorization_code",
            client_id: "client-failure-test",
            client_secret: "wrong-secret",
            code: "some-code",
            redirect_uri: "http://localhost/callback",
          }),
        })
      );
      statuses.push(response.status);
    }
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }

  // 前几次是「凭据无效」(401)，超过失败预算后转为 429
  assert.equal(statuses[0], 401);
  assert.ok(statuses.includes(429), `期望出现 429，实际序列: ${statuses.join(",")}`);
});
