import { getCurrentUserId, logError } from "@/lib/shared";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { SubscriptionStatus } from "@/types/subscription";
import { UnauthorizedError } from "@/types/errors";
import { legacyJsonError } from "@/lib/error-response";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const userId = await getCurrentUserId(request);
    // 这里不经过 validateSubscriptionAndUsage：那个函数要一个 feature 才能
    // 判断「能不能继续用」，而这是个「查全部状态」的端点。
    const snapshot = await getEntitlementSnapshot(userId);

    const response: SubscriptionStatus = {
      isSubscribed: snapshot.tier === "pro",
      // used 与 remaining 必须同源（都是「生成主题」这一档），
      // 否则前端会拿「全功能加总的已用」去减「生成的剩余」，出现自相矛盾的数字。
      requestsUsed: snapshot.freeAiByFeature["generate-theme"].used,
      requestsRemaining: snapshot.freeAiRequestsRemaining,
      byFeature: snapshot.freeAiByFeature,
    };

    return NextResponse.json(response);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return legacyJsonError("unauthorized", { status: 401 });
    }
    logError(error as Error);
    return legacyJsonError("Internal Server Error", { status: 500 });
  }
}
