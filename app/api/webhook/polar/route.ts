import {
  alertPolarWebhookDeadLetter,
  recordPolarWebhookDeadLetter,
} from "@/lib/webhook-dead-letter";
import { processPolarWebhookPayload, type PolarWebhookPayload } from "@/lib/polar-webhook";
import { validateEvent, WebhookVerificationError } from "@polar-sh/sdk/webhooks";
import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";

// 缺 secret 时返回 503，不让 next build 在收集页面数据阶段被迫伪造配置。
const webhookSecret = process.env.POLAR_WEBHOOK_SECRET;

export async function POST(request: NextRequest) {
  if (!webhookSecret) {
    console.error("[polar] POLAR_WEBHOOK_SECRET 未配置，webhook 请求被拒绝");
    return NextResponse.json({ error: "webhook not configured" }, { status: 503 });
  }

  const requestBody = await request.text();
  const webhookHeaders = {
    "webhook-id": request.headers.get("webhook-id") ?? "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
    "webhook-signature": request.headers.get("webhook-signature") ?? "",
  };

  let payload: PolarWebhookPayload;
  try {
    payload = validateEvent(requestBody, webhookHeaders, webhookSecret);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return NextResponse.json({ received: false }, { status: 403 });
    }
    throw error;
  }

  try {
    await processPolarWebhookPayload(payload);
    return NextResponse.json({ received: true });
  } catch (error) {
    let deadLetterId: string | null = null;
    try {
      deadLetterId = await recordPolarWebhookDeadLetter({
        eventId: webhookHeaders["webhook-id"] || null,
        payload,
        error,
      });
      await alertPolarWebhookDeadLetter({ id: deadLetterId, eventType: payload.type, error });
    } catch (deadLetterError) {
      // 死信故障不能吞掉原始错误，也不能把 5xx 改成成功。
      console.error("[polar] 死信写入失败：", deadLetterError);
      Sentry.captureException(deadLetterError, { extra: { eventType: payload.type } });
    }

    Sentry.captureException(error, {
      extra: { eventType: payload.type, deadLetterId },
    });
    // Polar 会对 5xx 重试；超过重试上限后仍可凭死信 ID 人工重放。
    return NextResponse.json({ error: "webhook processing failed", deadLetterId }, { status: 500 });
  }
}
