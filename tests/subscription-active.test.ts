import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { subscription, user } from "../db/schema";

test("同一用户有多条 active 订阅时取最新一条", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  globalRef.__zthemeDb = database;
  t.after(async () => {
    delete globalRef.__zthemeDb;
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "sub-user",
    name: "订阅用户",
    email: "sub-user@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const base = {
    amount: 1000,
    currency: "usd",
    recurringInterval: "month",
    status: "active",
    // 周期必须在未来：判定层要求 currentPeriodEnd > now，过期的订阅按免费处理
    currentPeriodStart: now,
    currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    startedAt: now,
    customerId: "customer_1",
    productId: "product_pro",
    checkoutId: "checkout_1",
    userId: "sub-user",
  };

  await database.insert(subscription).values([
    {
      ...base,
      id: "sub-old",
      createdAt: new Date(now.getTime() - 60_000),
    },
    {
      ...base,
      id: "sub-new",
      createdAt: now,
    },
  ]);

  const { getActiveSubscription } = await import("../lib/entitlements");
  const active = await getActiveSubscription("sub-user");
  assert.equal(active?.id, "sub-new");
});
