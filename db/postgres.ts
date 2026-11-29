import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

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

/** 固定 advisory lock 键：所有实例迁移前抢同一把锁。 */
const MIGRATION_LOCK_ID = 4275001;
const MIGRATION_MAX_ATTEMPTS = 5;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 带 advisory lock + 重试的启动迁移。
 *
 * 多实例/滚动部署时，每个实例都会走到这里：先抢同一把数据库 advisory lock，
 * 拿到锁的实例执行迁移，其余实例等待。数据库短暂不可用时按指数退避重试，
 * 而不是让容器一启动就退出。
 */
export async function migratePostgresWithLock(
  pool: Pool,
  db: ReturnType<typeof drizzle>,
  migrationsFolder = "./drizzle"
): Promise<void> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MIGRATION_MAX_ATTEMPTS; attempt += 1) {
    const client = await pool.connect().catch((error) => {
      lastError = error;
      return null;
    });

    if (!client) {
      console.warn(`[db] 连接数据库失败（第 ${attempt}/${MIGRATION_MAX_ATTEMPTS} 次）：`, lastError);
      if (attempt < MIGRATION_MAX_ATTEMPTS) await wait(1000 * 2 ** (attempt - 1));
      continue;
    }

    try {
      await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
      await migrate(db as never, { migrationsFolder });
      return;
    } catch (error) {
      lastError = error;
      console.warn(`[db] 迁移失败（第 ${attempt}/${MIGRATION_MAX_ATTEMPTS} 次）：`, error);
      if (attempt < MIGRATION_MAX_ATTEMPTS) await wait(1000 * 2 ** (attempt - 1));
    } finally {
      try {
        await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
      } catch {
        // 连接已断开时锁会随会话释放，这里不再制造二次异常
      }
      client.release();
    }
  }

  throw lastError instanceof Error ? lastError : new Error("数据库迁移失败");
}
