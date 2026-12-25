import { NextRequest, NextResponse } from "next/server";

import { handleError, jsonError } from "@/lib/error-response";
import { getNowpayQuota } from "@/lib/nowpay/service";
import { getCurrentUserId } from "@/lib/shared";

/**
 * GET /api/payments/nowpay/quota
 *
 * 查询当前登录用户的付费积分余额（quota.query）。
 * 查询失败返回非 2xx 与明确错误，绝不把失败当作零余额。
 * external_buyer_id 使用应用内用户 ID（与服务端核销时一致）。
 */
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);
    const result = await getNowpayQuota(userId);
    if (!result.ok) {
      return jsonError(
        "POINTS_UNAVAILABLE",
        result.error,
        result.subCode ? { subCode: result.subCode } : undefined,
        502
      );
    }
    return NextResponse.json(
      { quota: result.quota },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleError(error, { route: "/api/payments/nowpay/quota" });
  }
}
