import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { subscription, webhookDeadLetter } from "../db/schema";
import type { PolarWebhookPayload } from "../lib/polar-webhook";

const now = new Date().toISOString();
const payload = {
  type: "subscription.updated",
  data: {
    id: "sub_dead_letter",
    createdAt: now,
    modifiedAt: now,
    amount: 1000,
    currency: "usd",
    recurringInterval: "month",
    status: "active",
    currentPeriodStart: now,
    currentPeriodEnd: now,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    startedAt: now,
    endsAt: null,
    endedAt: null,
    customerId: "customer_1",
    productId: "product_pro",
    discountId: null,
    checkoutId: "checkout_1",
    customerCancellationReason: null,
    customerCancellationComment: null,
    metadata: {},
    customFieldData: {},
    customer: { externalId: null },
  },
} as unknown as PolarWebhookPayload;

test("webhook 死信按事件去重，并可重放写入订阅", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const { recordPolarWebhookDeadLetter, replayPolarWebhookDeadLetter } = await import(
    "../lib/webhook-dead-letter"
  );

  const id = await recordPolarWebhookDeadLetter({
    eventId: "event_1",
    payload,
    error: new Error("模拟处理失败"),
  });
  const duplicateId = await recordPolarWebhookDeadLetter({
    eventId: "event_1",
    payload,
    error: new Error("Polar 重试仍失败"),
  });
  assert.equal(duplicateId, id);

  const [pending] = await database
    .select()
    .from(webhookDeadLetter)
    .where(eq(webhookDeadLetter.id, id));
  assert.equal(pending.attempts, 2);
  assert.equal(pending.status, "pending");

  assert.equal(await replayPolarWebhookDeadLetter(id), "replayed");
  assert.equal(await replayPolarWebhookDeadLetter(id), "already-replayed");

  const [savedSubscription] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.id, "sub_dead_letter"));
  assert.equal(savedSubscription.status, "active");
  assert.equal(savedSubscription.productId, "product_pro");

  const [replayed] = await database
    .select()
    .from(webhookDeadLetter)
    .where(eq(webhookDeadLetter.id, id));
  assert.equal(replayed.status, "replayed");
  assert.ok(replayed.replayedAt instanceof Date);
});
