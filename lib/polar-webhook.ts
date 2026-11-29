import { db } from "@/db";
import { subscription } from "@/db/schema";
import { sql } from "drizzle-orm";
import type { validateEvent } from "@polar-sh/sdk/webhooks";

export type PolarWebhookPayload = ReturnType<typeof validateEvent>;

function safeParseDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  return new Date(value);
}

/** 线上投递与死信重放共用，保证两条路径的订阅写入口径一致。 */
export async function processPolarWebhookPayload(payload: PolarWebhookPayload) {
  const { data, type } = payload;
  if (
    type !== "subscription.created" &&
    type !== "subscription.active" &&
    type !== "subscription.canceled" &&
    type !== "subscription.revoked" &&
    type !== "subscription.uncanceled" &&
    type !== "subscription.updated"
  ) {
    return;
  }

  // 只记事件类型与对象 id：payload 里有客户邮箱/姓名等 PII，不能整份进日志。
  console.log("[polar] 收到订阅事件：", type, data.id);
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

  console.log("[polar] 写入订阅：", {
    id: subscriptionData.id,
    status: subscriptionData.status,
  });

  await db
    .insert(subscription)
    .values(subscriptionData)
    .onConflictDoUpdate({
      target: subscription.id,
      // 乱序/重放保护：只接受比库里更新的事件；没有 modifiedAt 的事件不得覆盖已有行。
      // Polar 会重试 5xx，死信重放也可能很晚才到达，没有这层守卫旧事件会把
      // 已取消的订阅改回 active。
      setWhere: subscriptionData.modifiedAt
        ? sql`${subscription.modifiedAt} is null or ${subscription.modifiedAt} < ${subscriptionData.modifiedAt}`
        : sql`false`,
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

  console.log("[polar] 订阅已更新");
}
