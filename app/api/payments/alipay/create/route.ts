import { NextRequest, NextResponse } from "next/server";

import { buildPagePayUrl, isAlipayConfigured } from "@/lib/alipay";
import { PRO_PACK_PRICE_CENTS } from "@/lib/constants";
import { createProOrder } from "@/lib/payment-service";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentUserId, logError } from "@/lib/shared";
import { SITE_URL } from "@/lib/site";

/**
 * POST /api/payments/alipay/create
 *
 * 登录用户创建一笔 30 天时长包订单，返回支付宝收银台 URL。
 * 金额与天数只从服务端常量读取，请求体不参与定价。
 */
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);

    const limited = await rateLimit(`alipay-create:${userId}`, {
      limit: 5,
      windowSeconds: 60,
    });
    if (!limited.success) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    if (!isAlipayConfigured()) {
      return NextResponse.json({ error: "alipay_not_configured" }, { status: 503 });
    }

    const order = await createProOrder(userId);
    const url = buildPagePayUrl({
      outTradeNo: order.id,
      amountCents: PRO_PACK_PRICE_CENTS,
      subject: "Ztheme 专业版 30 天",
      notifyUrl: `${SITE_URL}/api/payments/alipay/notify`,
      returnUrl: `${SITE_URL}/settings/portal?order=${order.id}`,
    });

    return NextResponse.json({ url, outTradeNo: order.id });
  } catch (error) {
    if ((error as Error)?.name === "UnauthorizedError") {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    logError(error as Error, { action: "alipay-create-order" });
    return NextResponse.json({ error: "create_order_failed" }, { status: 500 });
  }
}
