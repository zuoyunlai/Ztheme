import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { aiFeatureQuota, user } from "../db/schema";
import { resetDbForTests } from "../db";
import { AI_FEATURE_QUOTA } from "../lib/ai/features";
import { AI_GENERATE_FREE_LIMIT, AI_HELPER_FREE_LIMIT } from "../lib/constants";

/**
 * 付费墙：免费额度按功能分档。
 *
 * 改造前所有 AI 功能共用 user.ai_requests_used 一个计数器（5 次）。
 * 现在生成给 3 次、其余辅助功能各 1 次——一个总计数器回答不了
 * 「这个人用了几次生成、几次润色」，所以换成 ai_feature_quota 复合主键表。
 */
let client: PGlite;
let database: ReturnType<typeof drizzle>;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
});

after(async () => {
  resetDbForTests(null);
  await client.close();
});

async function seedUser(id: string) {
  const now = new Date();
  await database
    .insert(user)
    .values({
      id,
      name: id,
      email: `${id}@example.com`,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

const usedOf = async (userId: string, feature: string) =>
  (
    await database
      .select({ used: aiFeatureQuota.used })
      .from(aiFeatureQuota)
      .where(and(eq(aiFeatureQuota.userId, userId), eq(aiFeatureQuota.feature, feature)))
  )[0]?.used ?? 0;

test("配额表：生成 3 次、辅助各 1 次", () => {
  assert.equal(AI_FEATURE_QUOTA["generate-theme"], 3);
  assert.equal(AI_GENERATE_FREE_LIMIT, 3);
  assert.equal(AI_HELPER_FREE_LIMIT, 1);
  for (const feature of [
    "enhance-prompt",
    "audit-explain",
    "theme-extract",
    "suggest-tags",
    "derive-brand",
  ] as const) {
    assert.equal(AI_FEATURE_QUOTA[feature], 1, feature);
  }
});

test("生成主题：第 4 次被拒，且各功能的额度互不影响", async () => {
  await seedUser("quota-user");
  const { tryConsumeFeatureQuota } = await import("../lib/ai-usage-core");

  const take = (feature: "generate-theme" | "enhance-prompt", modelId = "m") =>
    tryConsumeFeatureQuota({ userId: "quota-user", feature, modelId });

  // 生成：3 次放行，第 4 次拒绝
  assert.ok(await take("generate-theme"));
  assert.ok(await take("generate-theme"));
  assert.ok(await take("generate-theme"));
  assert.equal(await take("generate-theme"), null);
  assert.equal(await usedOf("quota-user", "generate-theme"), 3);

  // 辅助功能有自己的 1 次，不受生成额度影响
  assert.ok(await take("enhance-prompt"));
  assert.equal(await take("enhance-prompt"), null);
  assert.equal(await usedOf("quota-user", "enhance-prompt"), 1);

  // 另一个辅助功能仍然可用（各 1 次）
  assert.ok(await take("audit-explain" as never));
});

test("并发抢占同一功能：严格封顶，不会超用", async () => {
  await seedUser("race-user");
  const { tryConsumeFeatureQuota } = await import("../lib/ai-usage-core");

  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      tryConsumeFeatureQuota({
        userId: "race-user",
        feature: "generate-theme",
        modelId: "m",
      })
    )
  );
  assert.equal(results.filter(Boolean).length, 3);
  assert.equal(await usedOf("race-user", "generate-theme"), 3);
});

test("失败退款会把功能计数还回去", async () => {
  await seedUser("refund-user");
  const { tryConsumeFeatureQuota, refundAiUsage } = await import("../lib/ai-usage-core");

  const usage = await tryConsumeFeatureQuota({
    userId: "refund-user",
    feature: "generate-theme",
    modelId: "m",
  });
  assert.ok(usage);
  assert.equal(await usedOf("refund-user", "generate-theme"), 1);

  // 服务端失败 → 退额：用量行标 refunded，功能计数减 1
  assert.equal(await refundAiUsage("refund-user", usage.id), true);
  assert.equal(await usedOf("refund-user", "generate-theme"), 0);

  // 退回来的那次可以再用
  assert.ok(
    await tryConsumeFeatureQuota({
      userId: "refund-user",
      feature: "generate-theme",
      modelId: "m",
    })
  );
});
