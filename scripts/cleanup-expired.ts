/**
 * 手动执行过期数据清理（供 cron / CI 定时调用）。
 *
 * 启动时已经自动清过一次（instrumentation.ts），这个脚本给「定时跑」的部署形态用：
 * 长时间运行的实例不会重启，光靠启动清理不够。
 *
 * 用法：npm run db:cleanup
 */

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[cleanup] 没有 DATABASE_URL，跳过");
    process.exit(1);
  }

  let pgliteClient: { close: () => Promise<void> } | undefined;
  if (url.startsWith("pglite:")) {
    const { openPglite } = await import("../db/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const opened = openPglite(url);
    await migrate(opened.db as never, { migrationsFolder: "./drizzle" });
    (globalThis as typeof globalThis & { __zthemeDb?: unknown }).__zthemeDb = opened.db;
    pgliteClient = opened.client as unknown as { close: () => Promise<void> };
  }

  try {
    const { cleanupExpiredData } = await import("../lib/cleanup-expired");
    const result = await cleanupExpiredData();
    console.log(
      `[cleanup] 授权码 ${result.authorizationCodes}、令牌 ${result.oauthTokens}、` +
        `用量 ${result.aiUsage}、已吊销令牌 ${result.revokedTokens}`
    );
  } finally {
    await pgliteClient?.close();
  }
}

main().catch((error) => {
  console.error("[cleanup] 失败：", error);
  process.exit(1);
});
