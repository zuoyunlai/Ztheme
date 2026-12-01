import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import test from "node:test";

const alipayKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const appKeys = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

process.env.ALIPAY_APP_ID = "2021000000000000";
process.env.ALIPAY_PRIVATE_KEY = appKeys.privateKey as string;
process.env.ALIPAY_PUBLIC_KEY = alipayKeys.publicKey as string;

function signParams(params: Record<string, string>): string {
  const content = Object.keys(params)
    .filter((key) => key !== "sign" && key !== "sign_type")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  return createSign("RSA-SHA256").update(content, "utf8").sign(alipayKeys.privateKey, "base64");
}

test("支付宝通知：验签通过才接受，篡改任一业务字段即失败", async () => {
  const { verifyNotifySignature } = await import("../lib/alipay");

  const params: Record<string, string> = {
    app_id: "2021000000000000",
    out_trade_no: "ZT20261201abc123",
    trade_no: "2026120122001456789",
    total_amount: "30.00",
    trade_status: "TRADE_SUCCESS",
    charset: "utf-8",
    sign_type: "RSA2",
  };
  params.sign = signParams(params);

  assert.equal(verifyNotifySignature(params), true);

  const tampered = { ...params, total_amount: "0.01" };
  assert.equal(verifyNotifySignature(tampered), false);

  const wrongApp: Record<string, string> = { ...params, app_id: "2021999999999999" };
  wrongApp.sign = signParams(wrongApp);
  // 签名本身有效，但金额/应用校验发生在路由层；这里只验证签名函数不因 app_id 变化误判
  assert.equal(verifyNotifySignature(wrongApp), true);
});

test("下单 URL 带上商户订单号、金额与签名", async () => {
  const { buildPagePayUrl } = await import("../lib/alipay");

  const url = buildPagePayUrl({
    outTradeNo: "ZT20261201order",
    amountCents: 3000,
    subject: "Ztheme 专业版 30 天",
    notifyUrl: "https://example.com/api/payments/alipay/notify",
    returnUrl: "https://example.com/settings/portal",
  });

  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, "https://openapi.alipay.com/gateway.do");
  assert.equal(parsed.searchParams.get("method"), "alipay.trade.page.pay");
  assert.ok(parsed.searchParams.get("sign"), "下单 URL 必须带签名");

  const biz = JSON.parse(parsed.searchParams.get("biz_content") ?? "{}") as Record<string, string>;
  assert.equal(biz.out_trade_no, "ZT20261201order");
  assert.equal(biz.total_amount, "30.00");
});
