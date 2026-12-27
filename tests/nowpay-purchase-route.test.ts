import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { NOWPAY_METHODS, setNowpayGatewayForTests } from "../lib/nowpay/gateway";
import type { NowpayRaw } from "../lib/nowpay/types";

/**
 * POST /api/payments/nowpay/purchase 的 handler 级契约：
 * - 未登录 401，参数非法 400；
 * - 未配置支付宝 503；档位无效 400；成功返回购买入口；
 * - 按用户限流：第 13 次请求返回 429。
 */
test("nowpay purchase 路由：鉴权、校验、购买入口与限流", async (t) => {
  const saved = {
    id: process.env.ALIPAY_APP_ID,
    key: process.env.ALIPAY_PRIVATE_KEY,
    pub: process.env.ALIPAY_PUBLIC_KEY,
    site: process.env.NEXT_PUBLIC_SITE_URL,
    secret: process.env.BETTER_AUTH_SECRET,
  };
  delete process.env.ALIPAY_APP_ID;
  delete process.env.ALIPAY_PRIVATE_KEY;
  delete process.env.ALIPAY_PUBLIC_KEY;
  process.env.NEXT_PUBLIC_SITE_URL = "https://ztheme.test";
  process.env.BETTER_AUTH_SECRET = "nowpay-purchase-route-test-secret-0123456789abcdef";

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
      ["NEXT_PUBLIC_SITE_URL", saved.site],
      ["BETTER_AUTH_SECRET", saved.secret],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const { auth } = await import("../lib/auth");
  const email = `purchase-route-${Date.now()}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { name: "purchase-route", email, password: "purchase-route-test-password" },
    asResponse: true,
  });
  assert.equal(signUp.status, 200);
  const cookie = signUp.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);

  const { POST } = await import("../app/api/payments/nowpay/purchase/route");
  const post = (body: unknown, withCookie = true) =>
    new NextRequest("http://localhost/api/payments/nowpay/purchase", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(withCookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    });

  // 未登录 401
  const anonymous = await POST(post({ skuId: "sku-100" }, false));
  assert.equal(anonymous.status, 401);

  // 参数非法 400
  const invalid = await POST(post({ skuId: 123 }));
  assert.equal(invalid.status, 400);

  // 未配置支付宝 503
  const notConfigured = await POST(post({ skuId: "sku-100" }));
  assert.equal(notConfigured.status, 503);

  // 配置好凭证 + 注入假网关
  process.env.ALIPAY_APP_ID = "test-app-id";
  process.env.ALIPAY_PRIVATE_KEY = "test-private-key";
  process.env.ALIPAY_PUBLIC_KEY = "nowpay-purchase-route-public-key";

  setNowpayGatewayForTests({
    async call(method): Promise<NowpayRaw> {
      if (method === NOWPAY_METHODS.chargeQuery) {
        return {
          code: "10000",
          capabilityStatus: "ENABLED",
          billingMode: "QUANTITY",
          quotaUnit: "POINT",
          chargingOptions: [
            { skuId: "sku-100", displayName: "100 积分包", price: "9.90", quotaAmount: 100 },
          ],
        };
      }
      if (method === NOWPAY_METHODS.purchaseCreate) {
        return {
          code: "10000",
          purchaseUrl: "alipays://platformapi/startapp?appId=1&page=test",
          purchaseQrCode: "https://mobilecodec.alipay.com/show.htm?code=test",
          expireTime: "2026-12-27 12:00:00",
        };
      }
      return { code: "10000" };
    },
  });

  // 档位无效 400
  const badSku = await POST(post({ skuId: "sku-missing" }));
  assert.equal(badSku.status, 400);

  // 成功返回购买入口
  const ok = await POST(post({ skuId: "sku-100" }));
  assert.equal(ok.status, 200);
  const payload = (await ok.json()) as {
    outRequestNo: string;
    purchaseUrl: string;
    purchaseQrCode: string;
    expireTime: string;
  };
  assert.ok(payload.outRequestNo.startsWith("NPB"));
  assert.ok(payload.purchaseUrl.startsWith("alipays://"));
  assert.ok(payload.purchaseQrCode.startsWith("https://"));

  // 按用户限流：此前已用 4 次额度（invalid / notConfigured / badSku / ok），再打 8 次到 12 次，第 13 次 429
  for (let i = 0; i < 8; i += 1) {
    const response = await POST(post({ skuId: "sku-100" }));
    assert.equal(response.status, 200, `第 ${i + 1} 次追加请求应放行`);
  }
  const limited = await POST(post({ skuId: "sku-100" }));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) >= 1);
});
