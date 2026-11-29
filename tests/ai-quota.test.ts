import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { aiUsage, user } from "../db/schema";

test("免费额度并发占用严格封顶，且计数与用量行一致", async (t) => {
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
  await database.insert(user).values([
    {
      id: "fresh-user",
      name: "新用户",
      email: "fresh@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "existing-user",
      name: "老用户",
      email: "existing@example.com",
      emailVerified: false,
      aiRequestsUsed: 3,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const { tryConsumeFreeQuota } = await import("../lib/ai-usage-core");

  const freshResults = await Promise.all(
    Array.from({ length: 12 }, () =>
      tryConsumeFreeQuota({ userId: "fresh-user", quota: 5, modelId: "test-model" })
    )
  );
  assert.equal(freshResults.filter(Boolean).length, 5);

  // 模拟迁移前已有 3 次用量的老用户：剩余只能占 2 次，不能重新拿 5 次。
  const existingResults = await Promise.all(
    Array.from({ length: 6 }, () =>
      tryConsumeFreeQuota({ userId: "existing-user", quota: 5, modelId: "test-model" })
    )
  );
  assert.equal(existingResults.filter(Boolean).length, 2);

  const usageRows = await database.select().from(aiUsage);
  assert.equal(usageRows.filter((row) => row.userId === "fresh-user").length, 5);
  assert.equal(usageRows.filter((row) => row.userId === "existing-user").length, 2);

  const counters = await database
    .select({ id: user.id, used: user.aiRequestsUsed })
    .from(user)
    .where(eq(user.id, "fresh-user"));
  assert.equal(counters[0]?.used, 5);

  const rejected = await tryConsumeFreeQuota({
    userId: "fresh-user",
    quota: 5,
    modelId: "test-model",
  });
  assert.equal(rejected, null);
});
