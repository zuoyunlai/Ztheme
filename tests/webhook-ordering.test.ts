import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { subscription } from "../db/schema";
import type { PolarWebhookPayload } from "../lib/polar-webhook";

function event(status: string, modifiedAt: string | null, id: string) {
  return {
    type: "subscription.updated",
    data: {
      id,
      createdAt: modifiedAt ?? new Date().toISOString(),
      modifiedAt,
      amount: 1000,
      currency: "usd",
      recurringInterval: "month",
      status,
      currentPeriodStart: modifiedAt ?? new Date().toISOString(),
      currentPeriodEnd: modifiedAt ?? new Date().toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: status === "canceled" ? modifiedAt : null,
      startedAt: modifiedAt ?? new Date().toISOString(),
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
}

test("乱序/无 modifiedAt 的 webhook 事件不会覆盖更新的订阅状态", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const { processPolarWebhookPayload } = await import("../lib/polar-webhook");

  const newer = new Date("2026-01-01T12:00:00.000Z");
  const older = new Date("2026-01-01T11:00:00.000Z");

  // 场景 1：较新的 canceled 先到，较旧的 active 后到（重试/死信重放）
  await processPolarWebhookPayload(event("canceled", newer.toISOString(), "sub_ordering"));
  await processPolarWebhookPayload(event("active", older.toISOString(), "sub_ordering"));

  const [ordered] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.id, "sub_ordering"));
  assert.equal(ordered.status, "canceled");
  assert.equal(ordered.modifiedAt?.toISOString(), newer.toISOString());

  // 场景 2：已有 active 订阅，随后到达一个没有 modifiedAt 的 canceled
  await processPolarWebhookPayload(
    event("active", "2026-01-01T12:00:00.000Z", "sub_no_modified")
  );
  await processPolarWebhookPayload(event("canceled", null, "sub_no_modified"));

  const [withoutModified] = await database
    .select()
    .from(subscription)
    .where(eq(subscription.id, "sub_no_modified"));
  assert.equal(withoutModified.status, "active");
});
