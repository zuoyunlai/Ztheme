import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { handleError, jsonError } from "@/lib/error-response";
import { createNowpayPurchase } from "@/lib/nowpay/service";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/read-json-with-limit";
import { getCurrentUserId } from "@/lib/shared";
import { RateLimitError } from "@/types/errors";

/**
 * POST /api/payments/nowpay/purchase
 *
 * 已登录用户为当前商品获取购买入口（purchase.create）。
 * 入参只允许 skuId（取自 charge.query 的 charging_options）；价格由支付宝托管页决定，
 * 这里与购买接口都不接收价格。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 2 * 1024;

const requestSchema = z.object({
  skuId: z.string().trim().min(1).max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);
    const limited = await rateLimit(
      `payments:nowpay:purchase:${userId}`,
      { limit: 12, windowSeconds: 60 },
      { failClosed: true }
    );
    if (!limited.success) throw new RateLimitError(limited.reset);

    const body = await readJsonBody(req, MAX_BODY_BYTES);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("VALIDATION_ERROR", "购买参数无效", undefined, 400);
    }

    const result = await createNowpayPurchase({
      userId,
      skuId: parsed.data.skuId,
    });
    if (!result.ok) {
      switch (result.reason) {
        case "invalid_sku":
          return jsonError("VALIDATION_ERROR", result.message, undefined, 400);
        case "not_configured":
          return jsonError("PAYMENTS_UNAVAILABLE", result.message, undefined, 503);
        case "product_unavailable":
          return jsonError("PRODUCT_UNAVAILABLE", result.message, undefined, 409);
        default:
          return jsonError(
            "PAYMENTS_UPSTREAM_ERROR",
            result.message,
            { subCode: result.subCode, outRequestNo: result.outRequestNo },
            502
          );
      }
    }

    return NextResponse.json(
      {
        outRequestNo: result.outRequestNo,
        purchaseUrl: result.purchaseUrl,
        purchaseQrCode: result.purchaseQrCode,
        expireTime: result.expireTime,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleError(error, { route: "/api/payments/nowpay/purchase" });
  }
}
