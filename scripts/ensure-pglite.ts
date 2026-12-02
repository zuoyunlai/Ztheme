import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith("pglite:")) {
    console.log("[db] DATABASE_URL 不是 pglite: 前缀，跳过本地嵌入式库初始化");
    return;
  }
  const { openPglite, pgliteDataDir } = await import("../db/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // 初始化脚本就是负责把目录建出来的那条路径
  const { existsSync, mkdirSync } = await import("node:fs");
  const dir = pgliteDataDir(url);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const { client, db } = openPglite(url);
  try {
    await migrate(db as never, { migrationsFolder: "./drizzle" });
    const res = await (
      client as unknown as {
        query: (q: string) => Promise<{ rows: unknown[] }>;
      }
    ).query("select count(*)::int as c from information_schema.tables where table_schema='public'");
    console.log(
      "[db] pglite 迁移完成：" + pgliteDataDir(url) + "，public 表数 " + JSON.stringify(res.rows)
    );
  } finally {
    await (client as unknown as { close: () => Promise<void> }).close();
  }
}

main().catch((err) => {
  console.error("[db] pglite 初始化失败：" + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
