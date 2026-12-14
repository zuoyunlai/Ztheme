/**
 * 0022（billing 表列名 camelCase → snake_case）的数据保留验证。
 *
 * 为什么单独一个脚本：`ALTER TABLE ... RENAME COLUMN` 本身不搬数据，但
 * drizzle-kit 生成迁移时顺带重建了外键、索引与唯一约束——只要有一处顺序
 * 或命名对不上，真实 PG 上就会在「DROP CONSTRAINT / ADD CONSTRAINT」这段
 * 直接失败。PGlite 的迁移测试虽然也会跑 0022，但它不覆盖真实 PG 的
 * 约束与锁语义，所以这里用 embedded-postgres 起一个真实的 PG 15：
 *
 *   1. 只应用 0000–0021（临时 migrations 目录，journal 截断到 0021）
 *   2. 用**旧列名**写入 subscription / payment_order 数据
 *   3. 应用 drizzle/0022_snake_case_billing.sql
 *   4. 断言行数、每个字段的值、约束/索引都还在，且新列名可读可写
 *
 * 跑法：npm run verify:rename-migration
 * CI：npm run verify:real-pg 会先跑迁移与并发验证，再跑本脚本。
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import EmbeddedPostgres from "embedded-postgres";

import { openPostgres } from "../db/postgres";

const PORT = 55434;
const DATA_DIR = ".tmp/rename-migration-pg";
const MIGRATION_SQL = join("drizzle", "0022_snake_case_billing.sql");
const JOURNAL = join("drizzle", "meta", "_journal.json");

let failures = 0;

const pgErrors: string[] = [];

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    console.log(`  ✔ ${name}${detail ? " —— " + detail : ""}`);
  } else {
    failures += 1;
    console.error(`  ✘ ${name}${detail ? " —— " + detail : ""}`);
  }
}

/** 把 drizzle/ 复制一份，只保留 idx <= 21 的迁移与对应 journal。 */
function preparePreRenameMigrations(): string {
  const folder = mkdtempSync(join(tmpdir(), "ztheme-pre-0022-"));
  const journal = JSON.parse(readFileSync(JOURNAL, "utf8")) as {
    version: string;
    dialect: string;
    entries: { idx: number; tag: string }[];
  };
  const kept = journal.entries.filter((entry) => entry.idx <= 21);

  mkdirSync(join(folder, "meta"), { recursive: true });
  for (const entry of kept) {
    cpSync(join("drizzle", `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
  }
  writeFileSync(
    join(folder, "meta", "_journal.json"),
    JSON.stringify({ ...journal, entries: kept }, null, 2) + "\n",
    "utf8"
  );
  return folder;
}

async function main() {
  console.log("[rename-pg] 启动嵌入式 PostgreSQL…");
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: "postgres",
    password: "postgres",
    port: PORT,
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (message) => {
      pgErrors.push(message);
      if (pgErrors.length > 200) pgErrors.shift();
    },
    onError: (message) => {
      pgErrors.push(message instanceof Error ? message.message : String(message));
    },
  });

  await pg.initialise();

  if (process.platform === "win32") {
    const confPath = join(DATA_DIR, "postgresql.conf");
    writeFileSync(
      confPath,
      readFileSync(confPath, "utf8") +
        "\n# 验证脚本追加：缩小共享内存段，避开 Windows 下的 segment 创建失败\n" +
        "shared_buffers = 16MB\nmax_connections = 20\n",
      "utf8"
    );
  }

  await pg.start();
  console.log(`[rename-pg] 已启动，端口 ${PORT}`);

  const adminUrl = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;
  const dbName = "ztheme_rename_check";
  const dbUrl = `postgres://postgres:postgres@127.0.0.1:${PORT}/${dbName}`;
  const migrationsFolder = preparePreRenameMigrations();

  const admin = openPostgres(adminUrl);
  try {
    await admin.pool.query(`drop database if exists ${dbName}`);
    await admin.pool.query(`create database ${dbName}`);
  } finally {
    await admin.close();
  }

  const { pool, db, close } = openPostgres(dbUrl);

  try {
    // ---------- 1. 旧 schema + 旧列名数据 ----------
    console.log("\n[1] 应用 0000–0021 并写入旧列名数据");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db as never, { migrationsFolder });

    const now = new Date("2026-01-02T03:04:05.000Z");
    const periodEnd = new Date("2026-02-02T03:04:05.000Z");
    const paidAt = new Date("2026-01-03T00:00:00.000Z");

    await pool.query(
      `insert into "user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
       values ($1, $2, $3, false, $4, $4)`,
      ["rename-user", "改名用户", "rename@example.com", now]
    );

    await pool.query(
      `insert into "subscription"
         ("id", "createdAt", "modifiedAt", "amount", "currency", "recurringInterval",
          "status", "currentPeriodStart", "currentPeriodEnd", "cancelAtPeriodEnd",
          "canceledAt", "startedAt", "endsAt", "endedAt", "customerId", "productId",
          "discountId", "checkoutId", "customerCancellationReason",
          "customerCancellationComment", "metadata", "customFieldData", "userId",
          "source", "plan", "granted_by", "note")
       values ($1, $2, $2, 2999, 'cny', 'month',
               'active', $2, $3, false,
               null, $2, $3, null, 'cus_1', 'prod_1',
               null, 'chk_1', 'too_expensive',
               '历史备注', '{"a":1}', '{"b":2}', $4,
               'manual', 'pro', 'cli:admin', '迁移前写入')`,
      ["sub-old", now, periodEnd, "rename-user"]
    );

    await pool.query(
      `insert into "payment_order"
         ("id", "userId", "provider", "plan", "days", "amountCents", "status",
          "tradeNo", "paidAt", "expiresAt", "rawNotify", "refundCents",
          "refundOutRequestNo", "refundRemainingDays", "refundUsedDays",
          "refundQuotedAt", "refundedAt", "createdAt", "updatedAt")
       values ($1, $2, 'alipay', 'pro', 30, 2999, 'paid',
               '2026010222001400000001', $3, $4, '{"trade_status":"TRADE_SUCCESS"}', 100,
               'refund-1', 12, 18,
               $3, null, $5, $5)`,
      ["order-old", "rename-user", paidAt, new Date("2026-01-09T00:00:00.000Z"), now]
    );

    const before = await pool.query(
      `select
         (select count(*)::int from "subscription") as subs,
         (select count(*)::int from "payment_order") as orders`
    );
    check("迁移前数据已写入", before.rows[0].subs === 1 && before.rows[0].orders === 1,
      `subscription=${before.rows[0].subs} payment_order=${before.rows[0].orders}`);

    // ---------- 2. 应用 0022 ----------
    console.log("\n[2] 应用 0022 列重命名");
    const statements = readFileSync(MIGRATION_SQL, "utf8")
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await pool.query(statement);
    }
    check("0022 语句全部执行", true, `${statements.length} 条`);

    // ---------- 3. 数据与结构断言 ----------
    console.log("\n[3] 断言数据不丢、新列可读写");
    const subs = await pool.query(`select * from "subscription"`);
    const orders = await pool.query(`select * from "payment_order"`);

    check("subscription 行数不变", subs.rows.length === 1);
    check("payment_order 行数不变", orders.rows.length === 1);

    const sub = subs.rows[0] ?? {};
    check("subscription 新列 userId 可读", sub.user_id === "rename-user");
    check("subscription 时间字段值不变",
      new Date(sub.created_at).toISOString() === now.toISOString() &&
      new Date(sub.current_period_end).toISOString() === periodEnd.toISOString(),
      `${sub.created_at} / ${sub.current_period_end}`);
    check("subscription 历史 JSON 字段值不变",
      sub.custom_field_data === '{"b":2}' && sub.metadata === '{"a":1}');
    check("subscription 取消原因字段值不变",
      sub.customer_cancellation_reason === "too_expensive" &&
      sub.customer_cancellation_comment === "历史备注");
    check("subscription 其余快照字段值不变",
      sub.amount === 2999 && sub.currency === "cny" &&
      sub.recurring_interval === "month" && sub.customer_id === "cus_1" &&
      sub.product_id === "prod_1" && sub.checkout_id === "chk_1" &&
      sub.source === "manual" && sub.plan === "pro" && sub.granted_by === "cli:admin");

    const order = orders.rows[0] ?? {};
    check("payment_order 新列 tradeNo 可读", order.trade_no === "2026010222001400000001");
    check("payment_order 金额与退款快照值不变",
      order.amount_cents === 2999 && order.refund_cents === 100 &&
      order.refund_remaining_days === 12 && order.refund_used_days === 18 &&
      order.refund_out_request_no === "refund-1");
    check("payment_order 原始通知与时间值不变",
      order.raw_notify === '{"trade_status":"TRADE_SUCCESS"}' &&
      new Date(order.paid_at).toISOString() === paidAt.toISOString(),
      `${order.paid_at}`);

    const oldColumns = await pool.query(
      `select column_name from information_schema.columns
       where table_name in ('subscription','payment_order')
         and column_name in ('userId','amountCents','tradeNo','currentPeriodEnd','createdAt','updatedAt')`
    );
    check("旧 camelCase 列已不存在", oldColumns.rows.length === 0,
      oldColumns.rows.map((r) => r.column_name).join(","));

    const constraints = await pool.query(
      `select conname from pg_constraint
       where conname in ('payment_order_trade_no_unique','payment_order_user_id_user_id_fk',
                         'subscription_user_id_user_id_fk')`
    );
    const constraintNames = constraints.rows.map((r) => r.conname);
    check("唯一约束已按新列名重建",
      constraintNames.includes("payment_order_trade_no_unique"));
    check("外键已按新列名重建",
      constraintNames.includes("payment_order_user_id_user_id_fk") &&
      constraintNames.includes("subscription_user_id_user_id_fk"));

    const indexes = await pool.query(
      `select indexname from pg_indexes where indexname in ('payment_order_user_idx','subscription_user_idx')`
    );
    check("用户索引已按新列名重建", indexes.rows.length === 2);

    // ---------- 4. 改名后可正常写入与约束生效 ----------
    console.log("\n[4] 改名后新写入与唯一约束");
    await pool.query(
      `insert into "subscription"
         ("id", "created_at", "status", "current_period_start", "current_period_end",
          "started_at", "user_id", "source", "plan")
       values ($1, $2, 'active', $2, $3, $2, $4, 'manual', 'pro')`,
      ["sub-new", now, periodEnd, "rename-user"]
    );
    const afterInsert = await pool.query(`select count(*)::int as c from "subscription"`);
    check("新列名写入成功", afterInsert.rows[0].c === 2, `行数 ${afterInsert.rows[0].c}`);

    let duplicateRejected = false;
    try {
      await pool.query(
        `insert into "payment_order"
           ("id", "user_id", "days", "amount_cents", "expires_at", "created_at", "updated_at")
         values ('order-dup', 'rename-user', 30, 2999, $1, $1, $1)`,
        [now]
      );
      await pool.query(
        `update "payment_order" set "trade_no" = '2026010222001400000001' where "id" = 'order-dup'`
      );
    } catch (error) {
      duplicateRejected = (error as { code?: string }).code === "23505";
    }
    check("trade_no 唯一约束仍然生效", duplicateRejected);

    console.log(
      failures === 0
        ? "\n[rename-pg] 全部通过：0022 改名不丢数据，约束/索引完整"
        : `\n[rename-pg] 有 ${failures} 项失败`
    );
  } finally {
    await close();
    await pg.stop();
    rmSync(migrationsFolder, { recursive: true, force: true });
    if (existsSync(DATA_DIR)) rmSync(DATA_DIR, { recursive: true, force: true });
  }

  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("[rename-pg] 运行失败：", message || "(无错误信息)");
  if (pgErrors.length > 0) {
    const fatal = pgErrors
      .join("")
      .split(/\r?\n/)
      .filter((line) => /FATAL|ERROR|could not|HINT|DETAIL/.test(line))
      .slice(-8);
    if (fatal.length > 0) {
      console.error("[rename-pg] PostgreSQL 报出的关键行：");
      for (const line of fatal) console.error("        " + line.trim());
    }
  }
  process.exitCode = 1;
});
