import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { count, eq } from "drizzle-orm";

import { defaultThemeState } from "../config/theme";
import { theme, user, subscription } from "../db/schema";
import { MAX_FREE_THEMES } from "../lib/constants";
import { ErrorCode } from "../types/errors";

const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };

// 为什么只用一个测试：db/index 的 Proxy 会把第一次连上的库缓存在模块作用域里，
// 同一个文件里再换库会拿到已经 close 的实例。两条场景共用同一个 PGlite 即可。
test("主题配额在边界上拦截免费用户，但放过订阅用户", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  globalRef.__zthemeDb = database;

  t.after(async () => {
    delete globalRef.__zthemeDb;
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

  await seedThemes("free-user", MAX_FREE_THEMES - 1);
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
      // 周期必须在未来：判定层要求 currentPeriodEnd > now，过期的订阅按免费处理
      currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      startedAt: now,
      customerId: "customer_1",
      productId: "product_pro",
      checkoutId: "checkout_1",
      userId: "pro-user",
      createdAt: now,
    },
    {
      // 状态还是 active，但周期已过 → 必须按免费版拦截（到期即回收）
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

  const lastFreeSlot = await createThemeForUser("free-user", {
    name: "最后一个免费名额",
    styles: defaultThemeState.styles,
  });
  assert.equal(lastFreeSlot.success, true);

  const blocked = await createThemeForUser("free-user", {
    name: "超出上限",
    styles: defaultThemeState.styles,
  });
  assert.equal(blocked.success, false);
  if (!blocked.success) {
    assert.equal(blocked.error.code, ErrorCode.THEME_LIMIT_REACHED);
  }

  const [freeCount] = await database
    .select({ value: count() })
    .from(theme)
    .where(eq(theme.userId, "free-user"));
  assert.equal(Number(freeCount?.value), MAX_FREE_THEMES, "被拦截的创建不能写进库里");

  const proCreated = await createThemeForUser("pro-user", {
    name: "订阅用户的新主题",
    styles: defaultThemeState.styles,
  });
  assert.equal(proCreated.success, true);

  // 订阅已过期（status 仍是 active）→ 必须按免费版拦截
  const expiredCreated = await createThemeForUser("expired-user", {
    name: "过期订阅用户的新主题",
    styles: defaultThemeState.styles,
  });
  assert.equal(expiredCreated.success, false, "过期的订阅不得继续放开主题数上限");
  if (!expiredCreated.success) {
    assert.equal(expiredCreated.error.code, ErrorCode.THEME_LIMIT_REACHED);
  }
});
