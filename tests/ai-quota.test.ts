import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { user } from "../db/schema";

/**
 * 额度分档之后，旧计数器 user.ai_requests_used 已整列删除。
 *
 * 这里钉住这个事实：分档额度只看 ai_feature_quota，存量用户没有被回填
 * 历史用量（等于重新给满额度）。如果将来有人把旧计数器接回判定路径，
 * 这个测试会先红。
 */
test("旧计数器不参与判定：历史计数很高的用户仍拿到完整分档额度", async (t) => {
  const client = new PGlite();
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });

  resetDbForTests(database);
  t.after(async () => {
    resetDbForTests(null);
    await client.close();
  });

  const now = new Date();
  await database.insert(user).values({
    id: "legacy-user",
    name: "老用户",
    email: "legacy@example.com",
    emailVerified: false,
    createdAt: now,
    updatedAt: now,
  });

  const { getEntitlementSnapshot } = await import("../lib/entitlements");
  const snapshot = await getEntitlementSnapshot("legacy-user");

  assert.equal(snapshot.tier, "free");
  assert.equal(snapshot.freeAiRequestsRemaining, 3, "生成档应当是完整的 3 次");
  assert.equal(snapshot.freeAiByFeature["generate-theme"].remaining, 3);
  assert.equal(snapshot.freeAiByFeature["enhance-prompt"].remaining, 1);
});
