import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { user } from "../db/schema";

/**
 * A2：db/index.ts 的缓存句柄可重置。
 *
 * 背景：db/index.ts 里的 Proxy 一旦解析过，就把第一个访问到的实例**永久**
 * 缓存进模块级 `_db`。原先测试只能手动操作 `globalThis.__zthemeDb`，
 * 而 `delete globalThis.__zthemeDb` **清不掉那个缓存**——于是同一进程内
 * 换实例时，后续查询继续打到已关闭的连接上，报 "PGlite is closed"。
 *
 * 这个症状看起来像业务 bug（额度退不掉、主题写不进去），实际是测试
 * 基础设施的问题。`resetDbForTests` 让它变成可控的。
 */
test("resetDbForTests 之后可以换用另一个数据库实例", async () => {
  const { resetDbForTests } = await import("../db");
  const { getFreeAiRequestsUsed } = await import("../lib/entitlements");

  const first = new PGlite();
  const firstDb = drizzle({ client: first });
  await migrate(firstDb, { migrationsFolder: "drizzle" });
  resetDbForTests(firstDb);

  const now = new Date();
  await firstDb.insert(user).values({
    id: "instance-a",
    name: "实例 A",
    email: "a@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  // 通过模块里的 db 读（走 Proxy 缓存）
  assert.equal(await getFreeAiRequestsUsed("instance-a"), 0);
  assert.equal(await getFreeAiRequestsUsed("instance-b"), 0);

  // 换实例：关掉第一个，重置句柄，接上第二个
  await first.close();
  const second = new PGlite();
  const secondDb = drizzle({ client: second });
  await migrate(secondDb, { migrationsFolder: "drizzle" });
  resetDbForTests(secondDb);

  try {
    await secondDb.insert(user).values({
      id: "instance-b",
      name: "实例 B",
      email: "b@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    // 关键断言：查询打到的是**新**实例，不是已关闭的旧实例
    assert.equal(await getFreeAiRequestsUsed("instance-b"), 0);

    const rows = await secondDb.select().from(user);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.id, "instance-b");
  } finally {
    resetDbForTests(null);
    await second.close();
  }
});

test("resetDbForTests(null) 之后模块不再缓存任何实例", async () => {
  const { resetDbForTests } = await import("../db");
  const { getFreeAiRequestsUsed } = await import("../lib/entitlements");

  resetDbForTests(null);

  // 没有 DATABASE_URL 时应明确报错，而不是用着一个陈旧实例
  const previousUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    await assert.rejects(() => getFreeAiRequestsUsed("whoever"), /DATABASE_URL is not set/);
  } finally {
    if (previousUrl !== undefined) process.env.DATABASE_URL = previousUrl;
  }
});
