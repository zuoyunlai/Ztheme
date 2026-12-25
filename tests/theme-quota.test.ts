import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { count, eq } from "drizzle-orm";

import { defaultThemeState } from "../config/theme";
import { theme, user, subscription } from "../db/schema";
import { MAX_FREE_THEMES } from "../lib/constants";

test("主题保存与分享不设上限：免费、历史订阅与过期订阅用户都能继续创建", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values([
    {
      id: "free-user",
      name: "免费用户",
      email: "free@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "pro-user",
      name: "订阅用户",
      email: "pro@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "expired-user",
      name: "订阅已过期用户",
      email: "expired@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const seedThemes = (userId: string, n: number) =>
    database.insert(theme).values(
      Array.from({ length: n }, (_, i) => ({
        id: `${userId}-theme-${i}`,
        userId,
        name: `主题 ${i}`,
        styles: defaultThemeState.styles,
        createdAt: now,
        updatedAt: now,
      }))
    );

  // 免费用户先占满旧的 10 套上限再多一套，验证上限确实取消
  await seedThemes("free-user", MAX_FREE_THEMES + 1);
  await seedThemes("pro-user", MAX_FREE_THEMES);
  await seedThemes("expired-user", MAX_FREE_THEMES);
  await database.insert(subscription).values([
    {
      id: "sub-pro",
      amount: 1000,
      currency: "usd",
      recurringInterval: "month",
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      startedAt: now,
      customerId: "customer_1",
      productId: "product_pro",
      checkoutId: "checkout_1",
      userId: "pro-user",
      createdAt: now,
    },
    {
      // 状态还是 active，但周期已过：历史订阅权益到期即回收，不影响主题创建
      id: "sub-expired",
      status: "active",
      currentPeriodStart: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000),
      currentPeriodEnd: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
      startedAt: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000),
      userId: "expired-user",
      createdAt: now,
    },
  ]);

  const { createThemeForUser } = await import("../lib/theme-service");

  const createdFree = await createThemeForUser("free-user", {
    name: "超过旧上限仍可创建",
    styles: defaultThemeState.styles,
  });
  assert.equal(createdFree.success, true);

  const createdPro = await createThemeForUser("pro-user", {
    name: "订阅用户的新主题",
    styles: defaultThemeState.styles,
  });
  assert.equal(createdPro.success, true);

  const createdExpired = await createThemeForUser("expired-user", {
    name: "过期订阅用户的新主题",
    styles: defaultThemeState.styles,
  });
  assert.equal(createdExpired.success, true, "过期订阅用户仍可自由保存主题");

  const [freeCount] = await database
    .select({ value: count() })
    .from(theme)
    .where(eq(theme.userId, "free-user"));
  assert.equal(Number(freeCount?.value), MAX_FREE_THEMES + 2);
});
