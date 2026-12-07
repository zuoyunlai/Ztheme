/**
 * 把本地 PGlite 库的数据搬到真实 Postgres。
 *
 *   # 源库由 .env.local 的 DATABASE_URL 决定（pglite:./.pglite）
 *   # 目标库用 ZTHEME_PG_TARGET 指定，或传第一个参数
 *   npx tsx scripts/migrate-pglite-to-postgres.ts "postgres://postgres:postgres@localhost:55432/ztheme"
 *
 * 只搬数据，不建表：先对目标库跑 `DATABASE_URL=... npm run db:migrate`。
 * 幂等：每条 insert 都 on conflict do nothing，重复执行不会报错也不会重复写。
 */
import { config } from "dotenv";

config({ path: ".env.local" });

// 按外键依赖排序：user → account/session → theme → theme_version
const TABLES = ["user", "account", "session", "theme", "theme_version"];

async function main() {
  const target = process.argv[2] ?? process.env.ZTHEME_PG_TARGET;
  if (!target) {
    console.error("缺少目标库：传参数或用 ZTHEME_PG_TARGET 指定 postgres://…");
    process.exit(1);
  }
  const source = process.env.DATABASE_URL;
  if (!source || !source.startsWith("pglite:")) {
    console.error("源库必须是 pglite:（当前 DATABASE_URL=" + (source ?? "未设置") + "）");
    process.exit(1);
  }

  const { openPglite } = await import("../db/pglite");
  const { Client } = await import("pg");
  const { client: pglite } = openPglite(source);
  const pg = new Client(target);
  await pg.connect();

  try {
    for (const table of TABLES) {
      const res = await (pglite as unknown as { query: (q: string) => Promise<{ rows: Record<string, unknown>[] }> }).query(
        'select * from "' + table + '"'
      );
      const rows = res.rows;
      if (rows.length === 0) {
        console.log("skip  " + table + "（源库 0 行）");
        continue;
      }
      const columns = Object.keys(rows[0] ?? {});
      const columnList = columns.map((c) => '"' + c + '"').join(", ");
      const placeholders = columns.map((_, index) => "$" + (index + 1)).join(", ");
      let inserted = 0;
      for (const row of rows) {
        const values = columns.map((c) => row[c]);
        const result = await pg.query(
          'insert into "' + table + '" (' + columnList + ') values (' + placeholders + ") on conflict do nothing",
          values
        );
        inserted += result.rowCount ?? 0;
      }
      console.log("copy  " + table + "：源 " + rows.length + " 行，写入 " + inserted + " 行");
    }
    const counts = await pg.query(
      'select (select count(*) from "user") as users, (select count(*) from theme) as themes'
    );
    console.log("done  目标库现在有 " + counts.rows[0].users + " 个账号 / " + counts.rows[0].themes + " 个主题");
  } finally {
    await (pglite as unknown as { close: () => Promise<void> }).close();
    await pg.end();
  }
}

main().catch((error) => {
  console.error("migrate 失败：" + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
