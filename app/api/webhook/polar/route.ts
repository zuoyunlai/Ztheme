import { db } from "@/db";
import { subscription } from "@/db/schema";
import { Webhooks } from "@polar-sh/nextjs";
import { NextRequest, NextResponse } from "next/server";

function safeParseDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  return new Date(value);
}


// 配置缺失时不在模块顶层抛错：那会让 next build 在「收集页面数据」阶段直接失败，
// 也会逼着本地与 CI 伪造一个 webhook secret 才能构建。改为惰性构造——
// 缺 secret 时该路由返回 503，其余页面照常构建与运行。
const webhookSecret = process.env.POLAR_WEBHOOK_SECRET;

const handlePolarWebhook = webhookSecret
  ? Webhooks({
      webhookSecret,
      onPayload: async ({ data, type }) => {
        if (
          type === "subscription.created" ||
          type === "subscription.active" ||
          type === "subscription.canceled" ||
          type === "subscription.revoked" ||
          type === "subscription.uncanceled" ||
          type === "subscription.updated"
        ) {
          console.log("🎯 Processing subscription webhook:", type);
          console.log("📦 Payload data:", JSON.stringify(data, null, 2));
          try {
            const userId = data.customer?.externalId;

            const subscriptionData = {
              id: data.id,
              createdAt: new Date(data.createdAt),
              modifiedAt: safeParseDate(data.modifiedAt),
              amount: data.amount,
              currency: data.currency,
              recurringInterval: data.recurringInterval,
              status: data.status,
              currentPeriodStart: safeParseDate(data.currentPeriodStart) || new Date(),
              currentPeriodEnd: safeParseDate(data.currentPeriodEnd) || new Date(),
              cancelAtPeriodEnd: data.cancelAtPeriodEnd || false,
              canceledAt: safeParseDate(data.canceledAt),
              startedAt: safeParseDate(data.startedAt) || new Date(),
              endsAt: safeParseDate(data.endsAt),
              endedAt: safeParseDate(data.endedAt),
              customerId: data.customerId,
              productId: data.productId,
              discountId: data.discountId || null,
              checkoutId: data.checkoutId || "",
              customerCancellationReason: data.customerCancellationReason || null,
              customerCancellationComment: data.customerCancellationComment || null,
              metadata: data.metadata ? JSON.stringify(data.metadata) : null,
              customFieldData: data.customFieldData ? JSON.stringify(data.customFieldData) : null,
              userId: userId as string | null,
            };

            console.log("💾 Final subscription data:", {
              id: subscriptionData.id,
              status: subscriptionData.status,
              userId: subscriptionData.userId,
              amount: subscriptionData.amount,
            });

            await db
              .insert(subscription)
              .values(subscriptionData)
              .onConflictDoUpdate({
                target: subscription.id,
                set: {
                  modifiedAt: subscriptionData.modifiedAt || new Date(),
                  amount: subscriptionData.amount,
                  currency: subscriptionData.currency,
                  recurringInterval: subscriptionData.recurringInterval,
                  status: subscriptionData.status,
                  currentPeriodStart: subscriptionData.currentPeriodStart,
                  currentPeriodEnd: subscriptionData.currentPeriodEnd,
                  cancelAtPeriodEnd: subscriptionData.cancelAtPeriodEnd,
                  canceledAt: subscriptionData.canceledAt,
                  startedAt: subscriptionData.startedAt,
                  endsAt: subscriptionData.endsAt,
                  endedAt: subscriptionData.endedAt,
                  customerId: subscriptionData.customerId,
                  productId: subscriptionData.productId,
                  discountId: subscriptionData.discountId,
                  checkoutId: subscriptionData.checkoutId,
                  customerCancellationReason: subscriptionData.customerCancellationReason,
                  customerCancellationComment: subscriptionData.customerCancellationComment,
                  metadata: subscriptionData.metadata,
                  customFieldData: subscriptionData.customFieldData,
                  userId: subscriptionData.userId,
                },
              });

            console.log("🎉 Subscription data upserted successfully");
          } catch (error) {
            console.error("❌ Error processing subscription webhook:", error);
          }
        }
      },
    })
  : null;

export async function POST(request: NextRequest) {
  if (!handlePolarWebhook) {
    console.error("[polar] POLAR_WEBHOOK_SECRET 未配置，webhook 请求被拒绝");
    return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  }
  return handlePolarWebhook(request);
}
