import { getCurrentUserId, logError } from "@/lib/shared";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { SubscriptionStatus } from "@/types/subscription";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const userId = await getCurrentUserId(request);
    // 这里不经过 validateSubscriptionAndUsage：那个函数要一个 feature 才能
    // 判断「能不能继续用」，而这是个「查全部状态」的端点。
    const snapshot = await getEntitlementSnapshot(userId);

    const response: SubscriptionStatus = {
      isSubscribed: snapshot.tier === "pro",
      requestsUsed: snapshot.freeAiRequestsUsed,
      requestsRemaining: snapshot.freeAiRequestsRemaining,
      byFeature: snapshot.freeAiByFeature,
    };

    return NextResponse.json(response);
  } catch (error) {
    logError(error as Error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
