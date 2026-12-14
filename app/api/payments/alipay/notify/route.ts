import { NextRequest } from "next/server";

import {
  getAlipayAppId,
  getAlipaySellerId,
  isAlipayConfigured,
  verifyNotifySignature,
} from "@/lib/alipay";
import {
  PaymentAmountMismatchError,
  PaymentConflictError,
  closeOrder,
  getOrderByOutTradeNo,
  grantSubscriptionForPaidOrder,
} from "@/lib/payment-service";
import { readTextWithLimit, RequestBodyTooLargeError } from "@/lib/read-json-with-limit";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { logError } from "@/lib/shared";

/**
 * POST /api/payments/alipay/notify
 *
 * 支付宝异步通知。只有验签通过、app_id / 金额 / 订单都对得上的通知才能开通权益。
 * 返回纯文本 success 让支付宝停止重试；任何不确定的情况返回 failure。
 */
export const runtime = "nodejs";

const MAX_NOTIFY_BYTES = 64 * 1024;
const SUCCESS = "success";
const FAILURE = "failure";

function text(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  if (!isAlipayConfigured()) return text(FAILURE, 503);

  // 验签是 RSA 运算：匿名请求也应在读 body / 验签前先过一道闸。
  // 取不到可信 IP 时退化为全局限流（额度更高，避免反代未配置时误伤）。
  const ip = clientIp(req.headers);
  const limited = await rateLimit(`alipay:notify:${ip ?? "global"}`, {
    limit: ip ? 120 : 600,
    windowSeconds: 60,
  });
  if (!limited.success) {
    return new Response(FAILURE, {
      status: 429,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "Retry-After": String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))),
      },
    });
  }

  let raw: string;
  try {
    raw = await readTextWithLimit(req, MAX_NOTIFY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return text(FAILURE, 413);
    throw error;
  }

  const params: Record<string, string> = {};
  new URLSearchParams(raw).forEach((value, key) => {
    params[key] = value;
  });

  if (!params.out_trade_no || !params.trade_no || !params.trade_status) {
    return text(FAILURE, 400);
  }

  try {
    if (!verifyNotifySignature(params)) {
      console.warn("[alipay] 通知验签失败：", params.out_trade_no);
      return text(FAILURE, 400);
    }

    if (params.app_id !== getAlipayAppId()) {
      console.warn("[alipay] app_id 不匹配：", params.out_trade_no);
      return text(FAILURE, 400);
    }

    const sellerId = getAlipaySellerId();
    if (sellerId && params.seller_id !== sellerId) {
      console.warn("[alipay] seller_id 不匹配：", params.out_trade_no);
      return text(FAILURE, 400);
    }

    const order = await getOrderByOutTradeNo(params.out_trade_no);
    if (!order) {
      console.warn("[alipay] 未知订单：", params.out_trade_no);
      return text(FAILURE, 400);
    }

    const amount = Number(params.total_amount);
    const amountCents = Number.isFinite(amount) ? Math.round(amount * 100) : NaN;
    if (!Number.isFinite(amountCents) || amountCents !== order.amountCents) {
      console.warn("[alipay] 金额不匹配：", params.out_trade_no);
      return text(FAILURE, 400);
    }

    if (params.trade_status === "TRADE_SUCCESS" || params.trade_status === "TRADE_FINISHED") {
      const result = await grantSubscriptionForPaidOrder({
        outTradeNo: params.out_trade_no,
        tradeNo: params.trade_no,
        amountCents,
        rawNotify: JSON.stringify(params),
      });
      if (result === "not_found") return text(FAILURE, 400);
      if (result === "user_deleted") {
        // 钱到账了但账号已删除：不能发权益，也不该让支付宝无限重试。
        // 留一条错误日志给维护者人工退款。
        logError(new Error("已删号用户的支付通知，需要人工退款"), {
          action: "alipay-notify-user-deleted",
          outTradeNo: params.out_trade_no,
          tradeNo: params.trade_no,
        });
        return text(SUCCESS);
      }
      return text(SUCCESS);
    }

    if (params.trade_status === "TRADE_CLOSED") {
      await closeOrder(params.out_trade_no);
      return text(SUCCESS);
    }

    // WAIT_BUYER_PAY 等中间态：确认收到，但不开通
    return text(SUCCESS);
  } catch (error) {
    if (error instanceof PaymentAmountMismatchError || error instanceof PaymentConflictError) {
      console.warn("[alipay] 通知被拒绝：", params.out_trade_no, error.name);
      return text(FAILURE, 400);
    }
    logError(error as Error, { action: "alipay-notify", outTradeNo: params.out_trade_no });
    return text(FAILURE, 500);
  }
}
