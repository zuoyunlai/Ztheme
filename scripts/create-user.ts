import { config } from "dotenv";
import { connect } from "node:net";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";

config({ path: ".env.local" });

/**
 * 创建首个（或额外）邮箱密码账号。
 *
 * 生产默认关闭邮箱密码注册，OAuth 也未必配置；全新自托管实例需要一个
 * 不进 HTTP 的引导出口。该脚本直接写 better-auth 的 user/account 表，
 * 创建后即可用邮箱密码登录，不依赖邮件 webhook。
 *
 * 用法：
 *   npm run db:create-user <邮箱> <密码> [姓名]
 *
 * PGlite 是单进程文件库：服务在跑时拒绝执行，避免两个进程同时打开损坏 WAL。
 */
function portInUse(port = 3001): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.setTimeout(800);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("timeout", () => { socket.destroy(); resolve(false); });
    socket.once("error", () => resolve(false));
  });
}

type Queryable = {
  query: <T = { rows: unknown[] }>(sql: string, params?: unknown[]) => Promise<T>;
};

async function main() {
  const [emailRaw, password, nameArg] = process.argv.slice(2);
  const email = emailRaw?.trim().toLowerCase();

  if (!email || !password) {
    console.error("用法：npm run db:create-user <邮箱> <密码> [姓名]");
    process.exit(1);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("[create-user] 邮箱格式不正确");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("[create-user] 密码至少 8 位");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[create-user] 未设置 DATABASE_URL");
    process.exit(1);
  }

  const isPglite = url.startsWith("pglite:");
  if (isPglite) {
    if (await portInUse()) {
      console.error("[create-user] 3001 端口已被监听（dev server 在跑），请先停掉再创建账号");
      process.exit(1);
    }
  }

  const { hashPassword } = await import("better-auth/crypto");
  const hash = await hashPassword(password);
  const now = new Date();
  const id = randomUUID();
  const name = nameArg?.trim() || email.split("@")[0] || "Ztheme 用户";

  let executor: Queryable;
  let close: () => Promise<void>;

  if (isPglite) {
    const { openPglite, pgliteDataDir } = await import("../db/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const dir = pgliteDataDir(url);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const { client, db } = openPglite(url);
    await migrate(db as never, { migrationsFolder: "./drizzle" });
    executor = client as unknown as Queryable;
    close = () => client.close();
  } else if (/^postgres(ql)?:\/\//.test(url)) {
    const { openPostgres, migratePostgresWithLock } = await import("../db/postgres");
    const { pool, db, close: closePool } = openPostgres(url);
    await migratePostgresWithLock(pool, db);
    executor = pool as unknown as Queryable;
    close = closePool;
  } else {
    console.error("[create-user] 只支持 pglite: 或 postgres:// 连接串");
    process.exit(1);
  }

  try {
    const existing = await executor.query<{ rows: { id: string }[] }>(
      'select id from "user" where lower(email) = $1 limit 1',
      [email]
    );
    if (existing.rows.length > 0) {
      console.error("[create-user] 该邮箱已存在：" + email);
      process.exit(1);
    }

    await executor.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, $2, $3, true, $4, $5)`,
      [id, name, email, now, now]
    );
    await executor.query(
      `insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values ($1, $2, 'credential', $3, $4, $5, $6)`,
      [randomUUID(), id, id, hash, now, now]
    );

    console.log("[create-user] 已创建：" + email);
    console.log("[create-user] 现在可用邮箱密码登录；如开启了邮箱验证，该账号已标记为已验证");
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error("[create-user] 失败：" + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
