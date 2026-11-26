/**
 * 本地真实 Postgres（免 Docker、免管理员）。
 *
 *   npm run db:local          # 起库（首次会下载 Postgres 二进制，约 1 分钟）
 *   npm run db:local -- stop  # 停库
 *
 * 起来之后另开终端：
 *   DATABASE_URL="postgres://postgres:postgres@localhost:55432/ztheme" npm run db:migrate
 *   DATABASE_URL="postgres://postgres:postgres@localhost:55432/ztheme" npm run dev
 *   # 或生产验证：npm run build && PORT=3002 npm start
 *
 * 数据目录 ./.pgdata 已在 .gitignore 里；删掉它等于清库。
 */
import EmbeddedPostgres from "embedded-postgres";

const PORT = Number(process.env.ZTHEME_PG_PORT ?? 55432);
const DB_NAME = process.env.ZTHEME_PG_DB ?? "ztheme";
const USER = "postgres";
const PASSWORD = "postgres";
const DATA_DIR = "./.pgdata";
const URL = `postgres://${USER}:${PASSWORD}@localhost:${PORT}/${DB_NAME}`;
const MAINTENANCE_URL = `postgres://${USER}:${PASSWORD}@localhost:${PORT}/postgres`;

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: USER,
  password: PASSWORD,
  port: PORT,
  persistent: true,
  // Windows 中文系统默认 locale 是 GBK（Chinese (Simplified)_China.936），
  // initdb 在该 locale 下找不到文本检索配置会直接失败；强制 C locale + UTF8 最稳。
  initdbFlags: ["--locale=C", "--encoding=UTF8"],
});

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error === undefined || error === null) return "（没有错误信息；端口可能已被另一个 postgres 占用，先 npm run db:local -- stop）";
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

async function ensureDatabase() {
  const { Client } = await import("pg");
  const client = new Client(MAINTENANCE_URL);
  await client.connect();
  try {
    const existing = await client.query("select 1 from pg_database where datname = $1", [DB_NAME]);
    if (existing.rowCount === 0) {
      await client.query('create database "' + DB_NAME + '"');
      console.log("[pg] 已创建数据库 " + DB_NAME);
    }
  } finally {
    await client.end();
  }
}

async function start() {
  const path = await import("node:path");
  const fs = await import("node:fs");

  if (!fs.existsSync(path.join(DATA_DIR, "PG_VERSION"))) {
    await pg.initialise();
  }
  await pg.start();
  await ensureDatabase();
  console.log("[pg] 已启动 " + URL);
  console.log("[pg] 下一步：DATABASE_URL=\"" + URL + "\" npm run db:migrate");
}

async function stop() {
  await pg.stop();
  console.log("[pg] 已停止");
}

const command = process.argv[2] ?? "start";

(command === "stop" ? stop() : start()).catch((error) => {
  console.error("[pg] 失败：" + messageOf(error));
  process.exit(1);
});
