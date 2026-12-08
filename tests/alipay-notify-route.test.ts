import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

import { paymentOrder, subscription, user } from "../db/schema";
import { PRO_PACK_DAYS, PRO_PACK_PRICE_CENTS } from "../lib/constants";

/**
 * 支付宝异步通知的 handler 级契约。
 * 用自签 RSA 密钥构造真实验签路径，覆盖：未配置、超限、缺字段、验签失败、
 * app_id / seller_id / 订单 / 金额不符、成功开通、重放、冲突、关单与中间态。
 */

const APP_ID = "2021000000000001";
const SELLER_ID = "2088000000000001";
const NOTIFY_URL = "http://localhost/api/payments/alipay/notify";
const TOTAL_AMOUNT = (PRO_PACK_PRICE_CENTS / 100).toFixed(2);

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

/** 与 alipay-sdk 一致：去掉 sign，按 key 排序后 `k=v` 用 & 连接，RSA-SHA256 签名。 */
function signedBody(params: Record<string, string>): string {
  const canonical = Object.keys(params)
    .filter((key) => key !== "sign")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  const signature = sign("RSA-SHA256", Buffer.from(canonical, "utf8"), privateKey).toString(
    "base64"
  );
  return new URLSearchParams({ ...params, sign: signature }).toString();
}

function notifyParams(
  overrides: Partial<Record<string, string>> & { outTradeNo: string }
): Record<string, string> {
  const { outTradeNo, ...rest } = overrides;
  return {
    app_id: APP_ID,
    seller_id: SELLER_ID,
    out_trade_no: outTradeNo,
    trade_no: `ALI-${outTradeNo}`,
    trade_status: "TRADE_SUCCESS",
    total_amount: TOTAL_AMOUNT,
    sign_type: "RSA2",
    ...rest,
  };
}

async function post(body: string) {
  const { POST } = await import("../app/api/payments/alipay/notify/route");
  const request = new NextRequest(NOTIFY_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  return POST(request);
}

test("支付宝通知：验签、订单核对与权益开通", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  const envKeys = [
    "ALIPAY_APP_ID",
    "ALIPAY_PRIVATE_KEY",
    "ALIPAY_PUBLIC_KEY",
    "ALIPAY_SELLER_ID",
    "ALIPAY_GATEWAY",
  ] as const;
  const savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

  t.after(async () => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
  await database.insert(user).values({
    id: "notify-owner",
    name: "付款用户",
    email: "notify-owner@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const baseOrder = {
    userId: "notify-owner",
    plan: "pro",
    days: PRO_PACK_DAYS,
    amountCents: PRO_PACK_PRICE_CENTS,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  };
  await database.insert(paymentOrder).values([
    { id: "order-ok", ...baseOrder },
    { id: "order-closed", ...baseOrder },
    { id: "order-wait", ...baseOrder },
    { id: "order-mismatch", ...baseOrder, amountCents: 1 },
    // user 删除后置空：钱到账但不发权益
    { id: "order-deleted-user", ...baseOrder, userId: null },
  ]);

  const countSubscriptions = async () => {
    const rows = await database.select().from(subscription);
    return rows.length;
  };
  const orderOf = async (id: string) => {
    const [row] = await database.select().from(paymentOrder).where(eq(paymentOrder.id, id));
    return row;
  };

  // 1. 未配置：直接 failure，不落库
  for (const key of envKeys) delete process.env[key];
  const unconfigured = await post("");
  assert.equal(unconfigured.status, 503);
  assert.equal(await unconfigured.text(), "failure");
  assert.equal(unconfigured.headers.get("cache-control"), "no-store");

  // 2. 配置后：超限 413、缺字段 400、验签失败 400
  process.env.ALIPAY_APP_ID = APP_ID;
  process.env.ALIPAY_PRIVATE_KEY = privateKey;
  process.env.ALIPAY_PUBLIC_KEY = publicKey;
  process.env.ALIPAY_SELLER_ID = SELLER_ID;

  const oversized = await post(`pad=${"a".repeat(70 * 1024)}`);
  assert.equal(oversized.status, 413);
  assert.equal(await oversized.text(), "failure");

  const missing = await post("out_trade_no=order-ok");
  assert.equal(missing.status, 400);

  const forged = await post(
    new URLSearchParams({ ...notifyParams({ outTradeNo: "order-ok" }), sign: "Zm9yZ2Vk" }).toString()
  );
  assert.equal(forged.status, 400);
  assert.equal(await forged.text(), "failure");

  // 3. 验签通过但核对不过：app_id / seller_id / 未知订单 / 金额
  const wrongApp = await post(signedBody(notifyParams({ outTradeNo: "order-ok", app_id: "other" })));
  assert.equal(wrongApp.status, 400);

  const wrongSeller = await post(
    signedBody(notifyParams({ outTradeNo: "order-ok", seller_id: "2088999999999999" }))
  );
  assert.equal(wrongSeller.status, 400);

  const unknownOrder = await post(signedBody(notifyParams({ outTradeNo: "order-unknown" })));
  assert.equal(unknownOrder.status, 400);

  const wrongAmount = await post(
    signedBody(notifyParams({ outTradeNo: "order-mismatch", total_amount: "0.02" }))
  );
  assert.equal(wrongAmount.status, 400);
  assert.equal(await countSubscriptions(), 0);

  // 4. TRADE_SUCCESS：开通一次权益
  const granted = await post(signedBody(notifyParams({ outTradeNo: "order-ok" })));
  assert.equal(granted.status, 200);
  assert.equal(await granted.text(), "success");

  const paidOrder = await orderOf("order-ok");
  assert.equal(paidOrder?.status, "paid");
  assert.equal(paidOrder?.tradeNo, "ALI-order-ok");
  assert.ok(paidOrder?.paidAt);
  const [sub] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.id, "alipay_order-ok"));
  assert.ok(sub);
  assert.equal(sub.userId, "notify-owner");
  assert.equal(sub.status, "active");
  assert.equal(sub.source, "alipay");
  assert.equal(sub.amount, PRO_PACK_PRICE_CENTS);
  assert.equal(await countSubscriptions(), 1);

  // 5. 重放同一笔交易：仍然 success，不重复开通
  const replay = await post(signedBody(notifyParams({ outTradeNo: "order-ok" })));
  assert.equal(replay.status, 200);
  assert.equal(await countSubscriptions(), 1);

  // 6. 已支付订单换成另一笔交易号：冲突，failure
  const conflict = await post(
    signedBody(notifyParams({ outTradeNo: "order-ok", trade_no: "ALI-OTHER" }))
  );
  assert.equal(conflict.status, 400);
  assert.equal(await conflict.text(), "failure");

  // 7. TRADE_CLOSED：关单，不开通
  const closed = await post(
    signedBody(notifyParams({ outTradeNo: "order-closed", trade_status: "TRADE_CLOSED" }))
  );
  assert.equal(closed.status, 200);
  assert.equal(await closed.text(), "success");
  assert.equal((await orderOf("order-closed"))?.status, "closed");

  // 8. 中间态：确认收到但不发权益
  const waiting = await post(
    signedBody(notifyParams({ outTradeNo: "order-wait", trade_status: "WAIT_BUYER_PAY" }))
  );
  assert.equal(waiting.status, 200);
  assert.equal(await waiting.text(), "success");
  assert.equal((await orderOf("order-wait"))?.status, "created");

  // 9. 已删号用户：返回 success 停止重试，但不开通权益
  const deletedUser = await post(signedBody(notifyParams({ outTradeNo: "order-deleted-user" })));
  assert.equal(deletedUser.status, 200);
  assert.equal(await deletedUser.text(), "success");
  assert.equal(await countSubscriptions(), 1);
});
