import { AlipaySdk } from "alipay-sdk";

/**
 * 支付宝 Vibe Pay「AI 网页应用收款」适配层。
 *
 * 只负责签名与页面支付 URL，不碰订单与权益——那些在 lib/payment-service.ts。
 * 私钥只从环境变量读取，绝不下发到客户端。
 */

type AlipayConfig = {
  appId: string;
  privateKey: string;
  alipayPublicKey: string;
  gateway?: string;
  sellerId?: string;
};

const envValue = (name: string): string => process.env[name]?.trim() ?? "";

/** 环境变量里的换行常被写成 \n 字面量；统一还原成真实换行。 */
const normalizeKey = (value: string): string => value.replace(/\\n/g, "\n");

const detectKeyType = (privateKey: string): "PKCS1" | "PKCS8" =>
  privateKey.includes("BEGIN RSA PRIVATE KEY") ? "PKCS1" : "PKCS8";

export function getAlipayConfig(): AlipayConfig | null {
  const appId = envValue("ALIPAY_APP_ID");
  const privateKey = normalizeKey(envValue("ALIPAY_PRIVATE_KEY"));
  const alipayPublicKey = normalizeKey(envValue("ALIPAY_PUBLIC_KEY"));

  if (!appId || !privateKey || !alipayPublicKey) return null;

  return {
    appId,
    privateKey,
    alipayPublicKey,
    gateway: envValue("ALIPAY_GATEWAY") || undefined,
    sellerId: envValue("ALIPAY_SELLER_ID") || undefined,
  };
}

export function isAlipayConfigured(): boolean {
  return getAlipayConfig() !== null;
}

export function getAlipayAppId(): string | null {
  return getAlipayConfig()?.appId ?? null;
}

export function getAlipaySellerId(): string | null {
  return getAlipayConfig()?.sellerId ?? null;
}

let cachedSdk: AlipaySdk | null = null;
let cachedFingerprint = "";

function sdkFingerprint(config: AlipayConfig): string {
  return [
    config.appId,
    config.gateway ?? "",
    config.privateKey.length,
    config.alipayPublicKey.length,
  ].join("|");
}

export function getAlipaySdk(): AlipaySdk {
  const config = getAlipayConfig();
  if (!config) throw new Error("支付宝未配置：缺少 ALIPAY_APP_ID / 私钥 / 支付宝公钥");

  const fingerprint = sdkFingerprint(config);
  if (!cachedSdk || cachedFingerprint !== fingerprint) {
    cachedSdk = new AlipaySdk({
      appId: config.appId,
      privateKey: config.privateKey,
      alipayPublicKey: config.alipayPublicKey,
      gateway: config.gateway ?? "https://openapi.alipay.com/gateway.do",
      signType: "RSA2",
      keyType: detectKeyType(config.privateKey),
      // 即刻收直连接口按 camelCase 读业务字段；显式固定，避免 SDK 默认值变化
      camelcase: true,
    });
    cachedFingerprint = fingerprint;
  }
  return cachedSdk;
}

/** 生成让浏览器跳转到支付宝收银台的 URL。 */
export function buildPagePayUrl(input: {
  outTradeNo: string;
  amountCents: number;
  subject: string;
  notifyUrl: string;
  returnUrl: string;
}): string {
  const totalAmount = (input.amountCents / 100).toFixed(2);

  return getAlipaySdk().pageExec("alipay.trade.page.pay", {
    method: "GET",
    notify_url: input.notifyUrl,
    return_url: input.returnUrl,
    bizContent: {
      out_trade_no: input.outTradeNo,
      total_amount: totalAmount,
      subject: input.subject,
      product_code: "FAST_INSTANT_TRADE_PAY",
      timeout_express: "30m",
    },
  });
}

/**
 * 交易退款（支持部分退款）。
 *
 * 两个必须注意的点：
 * 1. **部分退款一定要传唯一的 out_request_no**。不传会被当成整单退款，
 *    金额对不上时报 ACQ.REFUND_AMT_NOT_EQUAL_TOTAL。
 * 2. **原订单金额不能改**。退款是单独提交一个金额，扣掉的部分留在商户侧，
 *    不要在系统里把 order.amountCents 改小。
 *
 * 结果不确定时（超时 / 网络异常）应调 alipay.trade.fastpay.refund.query 复查，
 * 而不是重试退款——重试可能造成重复退款。
 */
export async function refundTrade(input: {
  outTradeNo: string;
  refundCents: number;
  outRequestNo: string;
  reason?: string;
}): Promise<{ success: boolean; tradeNo?: string; raw: unknown }> {
  const refundAmount = (input.refundCents / 100).toFixed(2);

  const result = (await getAlipaySdk().exec("alipay.trade.refund", {
    bizContent: {
      out_trade_no: input.outTradeNo,
      refund_amount: refundAmount,
      out_request_no: input.outRequestNo,
      ...(input.reason ? { refund_reason: input.reason.slice(0, 256) } : {}),
    },
  })) as {
    code?: string;
    subCode?: string;
    tradeNo?: string;
    fundChange?: string;
  };

  // 支付宝的成功判定：code=10000 且 fundChange=Y（资金实际发生变动）
  const success = result?.code === "10000" && result?.fundChange === "Y";
  return { success, tradeNo: result?.tradeNo, raw: result };
}

/** 异步通知验签：只认支付宝公钥能验证通过的参数。 */
export function verifyNotifySignature(params: Record<string, string>): boolean {
  return getAlipaySdk().checkNotifySign(params);
}

/**
 * 查询某笔退款请求的真实结果。
 *
 * 退款接口超时/网络异常时，**不要重试退款**，先查这里：
 * - `success: true, refunded: true`：钱已经退了，把本地状态补上；
 * - `success: true, refunded: false`：支付宝确认没有这笔退款，可以释放预占后重试；
 * - `success: false`：查询本身失败，结果仍不确定，必须人工对账。
 */
export async function queryRefund(input: {
  outTradeNo: string;
  outRequestNo: string;
}): Promise<{
  success: boolean;
  refunded: boolean;
  refundCents?: number;
  raw: unknown;
}> {
  const result = (await getAlipaySdk().exec("alipay.trade.fastpay.refund.query", {
    bizContent: {
      out_trade_no: input.outTradeNo,
      out_request_no: input.outRequestNo,
    },
  })) as {
    code?: string;
    refundStatus?: string;
    refund_amount?: string | number;
    [key: string]: unknown;
  };

  const amount = Number(result?.refund_amount);
  const refundCents = Number.isFinite(amount) ? Math.round(amount * 100) : undefined;
  const success = result?.code === "10000";
  const refundStatus = String(result?.refundStatus ?? result?.refund_status ?? "");
  const refunded =
    success && (refundStatus === "REFUND_SUCCESS" || (refundCents !== undefined && refundCents > 0));

  return { success, refunded, refundCents, raw: result };
}
