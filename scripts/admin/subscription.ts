/**
 * 手动开通 / 撤销专业版（支付通道就绪前的过渡通道）。
 *
 * 背景见 docs/adr/ADR-0001-付费墙分层与支付通道解耦.md：
 * 支付服务商（Polar）因国内不支持已移除，微信 / 支付宝尚未接入，
 * 但**付费墙本身要先立起来**。本脚本是唯一的开通入口——
 * 它写入的记录与将来微信 / 支付宝产出的记录对权益判定层完全同构。
 *
 * 用法（先停掉 npm run dev，PGlite 是单进程文件库，两个进程同时开会损坏数据）：
 *   npm run db:subscription grant <邮箱> [天数]   开通专业版，默认 30 天
 *   npm run db:subscription revoke <邮箱>          立即撤销
 *   npm run db:subscription list <邮箱>             查看当前订阅
 *
 * 数据库：DATABASE_URL 指向 pglite: 走本地嵌入式库；指向 postgres:// 走真实库。
 */
import { config } from "dotenv";
import { connect } from "node:net";
import { randomBytes } from "node:crypto";

config({ path: ".env.local" });

/** 端口是否已被监听（TCP，不看 HTTP 状态）。
 * PGlite 是单进程文件库，dev server 在跑时另一个进程再开同一个目录会损坏 WAL。
 */
function portInUse(port = 3001): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.setTimeout(800);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });
}

type QueryResult = { rows: Record<string, unknown>[] };
type QueryFn = (sql: string, params: unknown[]) => Promise<QueryResult>;

interface DbHandle {
  query: QueryFn;
  close: () => Promise<void>;
}

async function openDatabase(url: string): Promise<DbHandle> {
  if (url.startsWith("pglite:")) {
    const { openPglite } = await import("../../db/pglite");
    const { client } = openPglite(url);
    return {
      query: async (sql, params) =>
        (await client.query(sql, params as never[])) as unknown as QueryResult,
      close: async () => {
        await client.close();
      },
    };
  }

  if (/^postgres(ql)?:\/\//.test(url)) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url });
    return {
      query: async (sql, params) => {
        const res = await pool.query(sql, params as never[]);
        return { rows: res.rows as Record<string, unknown>[] };
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  throw new Error("不支持的 DATABASE_URL：" + url.split(":")[0] + "。只支持 pglite: 与 postgres://");
}

/** subscription.id 是 text 主键；用随机 UUID 即可，不要求任何 ID 语义。 */
function newSubscriptionId(): string {
  return "sub_" + randomBytes(12).toString("hex");
}

async function findUserId(query: QueryFn, email: string): Promise<string | null> {
  const res = await query('select id from "user" where lower(email) = lower($1)', [email]);
  const id = res.rows[0]?.id;
  return typeof id === "string" ? id : null;
}

async function grant(query: QueryFn, email: string, days: number, note: string): Promise<void> {
  const userId = await findUserId(query, email);
  if (!userId) {
    throw new Error(`找不到该邮箱的账号：${email}`);
  }

  const now = new Date();
  const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  // 先把该用户既有的生效订阅收掉，避免出现多条 active 记录。
  await query(
    `update "subscription" set "status" = 'canceled', "ended_at" = $2, "modified_at" = $2
     where "user_id" = $1 and "status" = 'active'`,
    [userId, now]
  );

  await query(
    `insert into "subscription"
       ("id", "created_at", "modified_at", "status", "current_period_start", "current_period_end",
        "cancel_at_period_end", "started_at", "source", "plan", "granted_by", "note", "user_id")
     values ($1, $2, $2, 'active', $2, $3, false, $2, 'manual', 'pro', $4, $5, $6)`,
    [newSubscriptionId(), now, end, "cli:admin", note, userId]
  );

  console.log(
    `[subscription] 已开通：${email}　到期 ${end.toISOString()}（${days} 天）` +
      (note ? `　备注：${note}` : "")
  );
}

async function revoke(query: QueryFn, email: string): Promise<void> {
  const userId = await findUserId(query, email);
  if (!userId) {
    throw new Error(`找不到该邮箱的账号：${email}`);
  }

  const now = new Date();
  const res = await query(
    `update "subscription" set "status" = 'canceled', "ended_at" = $2, "modified_at" = $2
     where "user_id" = $1 and "status" = 'active'`,
    [userId, now]
  );

  const affected = Number((res as unknown as { affectedRows?: number }).affectedRows ?? 0);
  console.log(
    affected > 0
      ? `[subscription] 已撤销：${email}`
      : `[subscription] 该账号没有生效中的订阅，无需撤销：${email}`
  );
}

async function list(query: QueryFn, email: string): Promise<void> {
  const userId = await findUserId(query, email);
  if (!userId) {
    throw new Error(`找不到该邮箱的账号：${email}`);
  }

  const res = await query(
    `select "id", "status", "current_period_start", "current_period_end", "source", "plan", "note"
     from "subscription" where "user_id" = $1 order by "created_at" desc`,
    [userId]
  );

  if (res.rows.length === 0) {
    console.log(`[subscription] 该账号没有任何订阅记录：${email}`);
    return;
  }

  console.log(`[subscription] ${email} 的订阅记录：`);
  for (const row of res.rows) {
    const end = row.current_period_end ? new Date(row.current_period_end as string) : null;
    const expired = end ? end.getTime() <= Date.now() : false;
    console.log(
      `  ${row.id}  status=${row.status}  source=${row.source}  plan=${row.plan}  ` +
        `到期=${end ? end.toISOString() : "-"}${expired ? "（已过期，判定层按免费处理）" : ""}` +
        (row.note ? `  备注=${row.note}` : "")
    );
  }
}

async function main() {
  const [command, email, arg3] = process.argv.slice(2);

  if (!command || !email) {
    console.error(
      "用法：\n" +
        "  npm run db:subscription grant <邮箱> [天数]\n" +
        "  npm run db:subscription revoke <邮箱>\n" +
        "  npm run db:subscription list <邮箱>"
    );
    process.exit(2);
  }

  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[subscription] DATABASE_URL 未设置");
    process.exit(1);
  }

  if (url.startsWith("pglite:") && (await portInUse())) {
    console.error("[subscription] 3001 端口已被监听（dev server 在跑或正在启动），请先停掉再执行");
    process.exit(1);
  }

  let days = 30;
  if (command === "grant" && arg3 !== undefined) {
    days = Number(arg3);
    if (!Number.isInteger(days) || days <= 0) {
      console.error("[subscription] 天数必须是正整数");
      process.exit(2);
    }
  }

  const handle = await openDatabase(url);
  try {
    if (command === "grant") {
      await grant(handle.query, email, days, "手动开通");
    } else if (command === "revoke") {
      await revoke(handle.query, email);
    } else if (command === "list") {
      await list(handle.query, email);
    } else {
      console.error(`未知命令：${command}（可用：grant / revoke / list）`);
      process.exit(2);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err) => {
  console.error("[subscription] 失败：" + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
