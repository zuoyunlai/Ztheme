/**
 * 手动执行过期数据清理（供 cron / CI 定时调用）。
 *
 * 启动时已经自动清过一次（instrumentation.ts），这个脚本给「定时跑」的部署形态用：
 * 长时间运行的实例不会重启，光靠启动清理不够。
 *
 * 用法：npm run db:cleanup
 */
import { openCliDatabase } from "./lib/cli-db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[cleanup] 没有 DATABASE_URL，跳过");
    process.exit(1);
  }

  const handle = await openCliDatabase(url);
  try {
    const { cleanupExpiredData } = await import("../lib/cleanup-expired");
    const result = await cleanupExpiredData();
    console.log(
      `[cleanup] 授权码 ${result.authorizationCodes}、令牌 ${result.oauthTokens}、` +
        `用量 ${result.aiUsage}、已吊销令牌 ${result.revokedTokens}`
    );
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error("[cleanup] 失败：", error);
  process.exit(1);
});
