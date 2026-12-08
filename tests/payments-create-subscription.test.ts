import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

import { paymentOrder } from "../db/schema";
import { PRO_PACK_DAYS, PRO_PACK_PRICE_CENTS } from "../lib/constants";

/**
 * 登录态资金链路的两条读/写端点：
 * - POST /api/payments/alipay/create：定价只信服务端常量、按用户限流、
 *   未配置 503、返回的收银台 URL 与订单一致；
 * - GET /api/subscription：免费与 Pro 两种快照，used/remaining 同源。
 */

const SITE = "https://ztheme.example";
const APP_ID = "2021000000000002";
const CREATE_URL = "http://localhost/api/payments/alipay/create";
const SUBSCRIPTION_URL = "http://localhost/api/subscription";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

test("下单与订阅：鉴权、限流、定价与快照", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const envKeys = [
    "BETTER_AUTH_SECRET",
    "NEXT_PUBLIC_SITE_URL",
    "BASE_URL",
    "ALIPAY_APP_ID",
    "ALIPAY_PRIVATE_KEY",
    "ALIPAY_PUBLIC_KEY",
    "ALIPAY_SELLER_ID",
    "ALIPAY_GATEWAY",
  ] as const;
  const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

  process.env.BETTER_AUTH_SECRET = "payments-create-subscription-secret-123456";
  process.env.NEXT_PUBLIC_SITE_URL = SITE;
  delete process.env.BASE_URL;
  delete process.env.ALIPAY_GATEWAY;

  t.after(async () => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    resetDbForTests(null);
    await client.close();
  });

  const { auth } = await import("../lib/auth");
  const { POST: createOrder } = await import("../app/api/payments/alipay/create/route");
  const { GET: getSubscription } = await import("../app/api/subscription/route");
  const { createProOrder, grantSubscriptionForPaidOrder } = await import(
    "../lib/payment-service"
  );

  const signUp = async (email: string) => {
    const response = await auth.api.signUpEmail({
      body: { name: email, email, password: "test-password-123" },
      asResponse: true,
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.ok(session?.user.id);
    return { userId: session.user.id, cookie };
  };

  const buyer = await signUp("buyer@example.com");
  const bursty = await signUp("bursty@example.com");

  const createWith = (cookie?: string) =>
    createOrder(
      new NextRequest(CREATE_URL, {
        method: "POST",
        headers: cookie ? { cookie } : {},
      })
    );

  // 1. 未登录 401
  const anonymous = await createWith();
  assert.equal(anonymous.status, 401);
  assert.equal(((await anonymous.json()) as { error?: string }).error, "unauthorized");

  // 2. 已登录但支付宝未配置 503
  for (const key of ["ALIPAY_APP_ID", "ALIPAY_PRIVATE_KEY", "ALIPAY_PUBLIC_KEY"] as const) {
    delete process.env[key];
  }
  const unconfigured = await createWith(buyer.cookie);
  assert.equal(unconfigured.status, 503);
  assert.equal(
    ((await unconfigured.json()) as { error?: string }).error,
    "alipay_not_configured"
  );

  // 3. 配置后正常下单：金额/天数只来自常量，URL 与订单一致
  process.env.ALIPAY_APP_ID = APP_ID;
  process.env.ALIPAY_PRIVATE_KEY = privateKey;
  process.env.ALIPAY_PUBLIC_KEY = publicKey;

  const created = await createWith(buyer.cookie);
  assert.equal(created.status, 200);
  const createdBody = (await created.json()) as { url?: string; outTradeNo?: string };
  assert.ok(createdBody.url);
  assert.ok(createdBody.outTradeNo);

  const payUrl = new URL(createdBody.url);
  assert.equal(payUrl.origin + payUrl.pathname, "https://openapi.alipay.com/gateway.do");
  assert.equal(payUrl.searchParams.get("app_id"), APP_ID);
  assert.ok(payUrl.searchParams.get("sign"));
  assert.equal(payUrl.searchParams.get("notify_url"), `${SITE}/api/payments/alipay/notify`);
  assert.equal(
    payUrl.searchParams.get("return_url"),
    `${SITE}/settings/portal?order=${createdBody.outTradeNo}`
  );
  const bizContent = JSON.parse(payUrl.searchParams.get("biz_content") ?? "{}") as {
    out_trade_no?: string;
    total_amount?: string;
    subject?: string;
  };
  assert.equal(bizContent.out_trade_no, createdBody.outTradeNo);
  assert.equal(bizContent.total_amount, (PRO_PACK_PRICE_CENTS / 100).toFixed(2));
  assert.ok(bizContent.subject?.includes(`${PRO_PACK_DAYS} 天`));

  const [order] = await database
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, createdBody.outTradeNo));
  assert.ok(order);
  assert.equal(order.userId, buyer.userId);
  assert.equal(order.amountCents, PRO_PACK_PRICE_CENTS);
  assert.equal(order.days, PRO_PACK_DAYS);
  assert.equal(order.status, "created");
  assert.ok(order.expiresAt.getTime() > Date.now());

  // 4. 每用户 5 次/分钟：第 6 次 429
  for (let i = 0; i < 5; i += 1) {
    const response = await createWith(bursty.cookie);
    assert.equal(response.status, 200, `第 ${i + 1} 次应成功`);
  }
  const limited = await createWith(bursty.cookie);
  assert.equal(limited.status, 429);
  assert.equal(((await limited.json()) as { error?: string }).error, "rate_limited");

  // 5. 订阅快照：未登录 401
  type Snapshot = {
    isSubscribed: boolean;
    requestsUsed: number;
    requestsRemaining: number | null;
    byFeature: Record<string, { used: number; limit: number; remaining: number }>;
  };
  const snapshotOf = async (cookie?: string) => {
    const response = await getSubscription(
      new NextRequest(SUBSCRIPTION_URL, { headers: cookie ? { cookie } : {} })
    );
    return { status: response.status, body: (await response.json()) as Snapshot };
  };

  const anonymousSnapshot = await snapshotOf();
  assert.equal(anonymousSnapshot.status, 401);

  // 6. 免费用户：generate-theme 的 used/remaining 同源
  const free = await snapshotOf(buyer.cookie);
  assert.equal(free.status, 200);
  assert.equal(free.body.isSubscribed, false);
  assert.equal(free.body.requestsUsed, 0);
  const generate = free.body.byFeature["generate-theme"];
  assert.ok(generate);
  assert.equal(generate.used, 0);
  assert.equal(free.body.requestsRemaining, generate.remaining);
  for (const quota of Object.values(free.body.byFeature)) {
    assert.equal(typeof quota.limit, "number");
    assert.equal(quota.remaining, quota.limit - quota.used);
  }

  // 7. 开通 Pro 后：isSubscribed=true，剩余额度序列化为 null（Infinity）
  const proOrder = await createProOrder(buyer.userId);
  const granted = await grantSubscriptionForPaidOrder({
    outTradeNo: proOrder.id,
    tradeNo: "ALI-SUB-1",
    amountCents: PRO_PACK_PRICE_CENTS,
  });
  assert.equal(granted, "granted");

  const pro = await snapshotOf(buyer.cookie);
  assert.equal(pro.status, 200);
  assert.equal(pro.body.isSubscribed, true);
  assert.equal(pro.body.requestsUsed, 0);
  assert.equal(pro.body.requestsRemaining, null);
  assert.equal(pro.body.byFeature["generate-theme"]?.used, 0);
});
