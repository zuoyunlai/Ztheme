import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";

/**
 * 真实 Postgres（TCP 直连）——自建库、云数据库、本地 Postgres 都走这条。
 *
 * 为什么单独一个文件、并且只能被运行时动态 import：
 * db/index.ts 会经 lib/auth.ts 进入 middleware 的 Edge 依赖图，而 pg 是纯 Node 实现。
 * 静态引进来，Edge 构建就会因为 node:net/node:tls 失败。
 */

export function isPostgresUrl(url: string | undefined | null): boolean {
  return typeof url === "string" && /^postgres(ql)?:\/\//.test(url);
}

export type PostgresConnection = {
  pool: Pool;
  db: ReturnType<typeof drizzle>;
  close: () => Promise<void>;
};

export function openPostgres(url: string): PostgresConnection {
  const pool = new Pool({ connectionString: url, max: 10 });
  const db = drizzle({ client: pool });
  return { pool, db, close: () => pool.end() };
}

/** 启动日志用：只暴露 host/db 名，绝不打印带密码的连接串 */
export function describePostgresUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const dbName = parsed.pathname.replace(/^\//, "") || "postgres";
    return `${parsed.hostname}:${parsed.port || "5432"}/${dbName}`;
  } catch {
    return "(无法解析的 DATABASE_URL)";
  }
}
