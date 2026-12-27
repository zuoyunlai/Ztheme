import { getAlipaySdk } from "@/lib/alipay";
import { createLogger } from "@/lib/logger";
import type { NowpayRaw } from "./types";

const logger = createLogger("nowpay");

/**
 * 即刻收 OpenAPI 的服务器网关。
 *
 * 只负责「签名请求 + 验签 + 拿回 JSON 对象」，不做业务判断；业务分类在
 * types.ts 与 service.ts。这样测试可以注入假网关，把状态机全部跑一遍而不发真实请求。
 */
export interface NowpayGateway {
  call(method: string, bizContent: Record<string, unknown>): Promise<NowpayRaw>;
}

export const NOWPAY_METHODS = {
  chargeQuery: "alipay.aipay.nowpaydirect.charge.query",
  purchaseCreate: "alipay.aipay.nowpaydirect.purchase.create",
  quotaQuery: "alipay.aipay.nowpaydirect.quota.query",
  quotaVerify: "alipay.aipay.nowpaydirect.quota.verify",
  quotaRefresh: "alipay.aipay.nowpaydirect.quota.refresh",
} as const;

let testGateway: NowpayGateway | null = null;

/** 仅测试使用：注入假网关。传 null 恢复真实 SDK。 */
export function setNowpayGatewayForTests(gateway: NowpayGateway | null): void {
  testGateway = gateway;
}

/**
 * 把 SDK 异常整理成一行可诊断文本（只用于服务端日志与 smoke 脚本）。
 * 不包含私钥；responseDataRaw 是支付宝返回的响应摘要，截断后便于定位验签/权限/网络问题。
 */
function describeGatewayError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const extra = error as Error & {
    code?: string;
    traceId?: string;
    responseHttpStatus?: number;
    responseDataRaw?: string;
    cause?: unknown;
  };
  const parts = [`${error.name}: ${error.message}`];
  if (extra.code) parts.push(`code=${extra.code}`);
  if (extra.responseHttpStatus) parts.push(`httpStatus=${extra.responseHttpStatus}`);
  if (extra.cause instanceof Error) parts.push(`cause=${extra.cause.message}`);
  if (typeof extra.responseDataRaw === "string" && extra.responseDataRaw.trim()) {
    parts.push(`response=${extra.responseDataRaw.replace(/\s+/g, " ").slice(0, 500)}`);
  }
  return parts.join(" | ").slice(0, 1200);
}

const alipayGateway: NowpayGateway = {
  async call(method, bizContent) {
    try {
      const sdk = getAlipaySdk();
      const params: Record<string, unknown> = { bizContent };
      const appAuthToken = process.env.ALIPAY_APP_AUTH_TOKEN?.trim();
      if (appAuthToken) params.appAuthToken = appAuthToken;
      // 必须让 SDK 用支付宝公钥验签后再读业务字段：未验签的 JSON 不能作为扣分依据。
      const result = await sdk.exec(method, params, { validateSign: true });
      if (!result || typeof result !== "object") return { transportError: "EMPTY_RESPONSE" };
      return result as NowpayRaw;
    } catch (error) {
      const detail = describeGatewayError(error);
      logger.error("网关调用失败", { method, detail });
      return {
        transportError: error instanceof Error ? error.name : "UnknownError",
        transportErrorDetail: detail,
      };
    }
  },
};

export function getNowpayGateway(): NowpayGateway {
  return testGateway ?? alipayGateway;
}
