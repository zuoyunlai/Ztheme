import { db } from "@/db";
import { webhookDeadLetter } from "@/db/schema";
import { processPolarWebhookPayload, type PolarWebhookPayload } from "@/lib/polar-webhook";
import * as Sentry from "@sentry/nextjs";
import cuid from "cuid";
import { eq, sql } from "drizzle-orm";

function messageOf(error: unknown) {
  return error instanceof Error ? error.stack ?? error.message : String(error);
}

export async function recordPolarWebhookDeadLetter(input: {
  eventId: string | null;
  payload: PolarWebhookPayload;
  error: unknown;
}) {
  const now = new Date();
  const values = {
    id: cuid(),
    eventId: input.eventId,
    eventType: input.payload.type,
    payload: input.payload,
    error: messageOf(input.error),
    status: "pending",
    attempts: 1,
    createdAt: now,
    updatedAt: now,
    replayedAt: null,
  };

  if (!input.eventId) {
    const [row] = await db.insert(webhookDeadLetter).values(values).returning({ id: webhookDeadLetter.id });
    return row.id;
  }

  // Polar 重试同一个 webhook-id 时累计次数，不制造一串重复死信。
  const [row] = await db
    .insert(webhookDeadLetter)
    .values(values)
    .onConflictDoUpdate({
      target: webhookDeadLetter.eventId,
      set: {
        payload: input.payload,
        error: values.error,
        status: "pending",
        attempts: sql`${webhookDeadLetter.attempts} + 1`,
        updatedAt: now,
        replayedAt: null,
      },
    })
    .returning({ id: webhookDeadLetter.id });

  return row.id;
}

export async function alertPolarWebhookDeadLetter(input: {
  id: string;
  eventType: string;
  error: unknown;
}) {
  const message = `Ztheme Polar webhook 死信：${input.eventType}，死信 ID ${input.id}，错误 ${messageOf(input.error).split("\n")[0]}`;
  // 未配置外部通道时，结构化错误日志就是保底告警通道。
  console.error("[webhook:dead-letter]", { id: input.id, eventType: input.eventType, error: input.error });

  const url = process.env.WEBHOOK_ALERT_URL;
  if (!url) return;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: message }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`告警通道返回 ${response.status}`);
  } catch (alertError) {
    // 告警失败不能覆盖 webhook 的原始处理错误。
    console.error("[webhook:dead-letter] 外部告警发送失败：", alertError);
    Sentry.captureException(alertError, {
      extra: { stage: "webhook-dead-letter-alert", deadLetterId: input.id },
    });
  }
}

export async function replayPolarWebhookDeadLetter(id: string) {
  const [entry] = await db.select().from(webhookDeadLetter).where(eq(webhookDeadLetter.id, id));
  if (!entry) throw new Error(`找不到死信：${id}`);
  if (entry.status === "replayed") return "already-replayed" as const;

  try {
    await processPolarWebhookPayload(entry.payload as PolarWebhookPayload);
    await db
      .update(webhookDeadLetter)
      .set({ status: "replayed", replayedAt: new Date(), updatedAt: new Date() })
      .where(eq(webhookDeadLetter.id, id));
    return "replayed" as const;
  } catch (error) {
    await db
      .update(webhookDeadLetter)
      .set({
        error: messageOf(error),
        attempts: sql`${webhookDeadLetter.attempts} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(webhookDeadLetter.id, id));
    throw error;
  }
}
