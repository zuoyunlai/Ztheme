/**
 * 真实 PostgreSQL 下的迁移与并发验证。
 *
 * 为什么需要这个文件：仓库里绝大多数数据库测试跑在 PGlite（wasm 嵌入式）
 * 上，而生产跑的是真实 Postgres。两者的**事务与并发语义并不完全一样**：
 * PGlite 走自己的串行事务队列，生产 PG 靠 `select ... for update` 的行锁
 * 做并发串行。也就是说「本地复现不出线上的锁竞争与并发写行为」。
 *
 * 本文件用 embedded-postgres 起一个**真实的 Postgres 进程**，验证：
 *   1. 迁移链（含本轮新增的 0014 / 0015）能在真实 PG 上跑通
 *   2. 免费额度占用的原子封顶在真实并发下成立（多连接同时抢）
 *   3. 退款逻辑在真实 PG 上同样幂等
 *
 * 它是**手动跑**的验证脚本，不进 `npm run test`：
 * 起一个真实 PG 进程要几秒，而且依赖 embedded-postgres 的平台二进制。
 * 跑法：node --import tsx scripts/verify-on-real-postgres.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import EmbeddedPostgres from "embedded-postgres";

import { openPostgres, migratePostgresWithLock } from "../db/postgres";

const PORT = 55433;
const DATA_DIR = ".tmp/real-pg-data";

let failures = 0;

/** PostgreSQL 自己的错误输出（embedded-postgres 的异常常常是空的）。 */
const pgErrors: string[] = [];

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    console.log(`  ✔ ${name}${detail ? " —— " + detail : ""}`);
  } else {
    failures += 1;
    console.error(`  ✘ ${name}${detail ? " —— " + detail : ""}`);
  }
}

async function main() {
  console.log("[real-pg] 启动嵌入式 PostgreSQL…");
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: "postgres",
    password: "postgres",
    port: PORT,
    persistent: false,
    // 固定 UTF8 + C locale：Windows 上默认会按系统 locale 推断出 GBK，
    // 而 GBK 不能作为服务端编码（PG 会警告并强制改 UTF8）。
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    // PG 的 FATAL / LOG 都走 stdout/stderr → onLog；onError 只在库自身
    // 出问题时用到。start() 里进程提前退出是无参 reject()，所以失败时
    // 必须把 onLog 收下的最后几行打出来，否则只能看到 "运行失败： undefined"。
    onLog: (message) => {
      pgErrors.push(message);
      if (pgErrors.length > 200) pgErrors.shift();
    },
    onError: (message) => {
      const text = message instanceof Error ? message.message : String(message);
      pgErrors.push(text);
    },
  });

  await pg.initialise();

  // 只有 Windows 需要这一步：PG 15 的 Windows 版用「windows」方式创建
  // 动态共享内存段，在受限会话里会失败（error code 1314），而它又不支持
  // 换成 file 模式。只能把段本身调小——段大小主要由 shared_buffers 决定
  // （默认 128MB，加锁等开销约 154MB）。
  //
  // Linux（CI 的 ubuntu-latest）没有这个限制，走默认配置最稳。
  if (process.platform === "win32") {
    const confPath = join(DATA_DIR, "postgresql.conf");
    const conf = readFileSync(confPath, "utf8");
    writeFileSync(
      confPath,
      conf +
        "\n# 验证脚本追加：缩小共享内存段，避开 Windows 下的 segment 创建失败\n" +
        "shared_buffers = 16MB\n" +
        "max_connections = 20\n",
      "utf8"
    );
  }

  await pg.start();
  console.log(`[real-pg] 已启动，端口 ${PORT}`);

  const url = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;
  const { pool, db, close } = openPostgres(url);

  try {
    // ---------- 1. 迁移链 ----------
    console.log("\n[1] 迁移链");
    await migratePostgresWithLock(pool, db);
    const tables = await pool.query(
      "select table_name from information_schema.tables where table_schema='public' order by table_name"
    );
    const names = tables.rows.map((r: { table_name: string }) => r.table_name);
    check("迁移跑通", names.length > 0, `${names.length} 张表`);

    const expected = ["user", "theme", "ai_usage", "oauth_app", "oauth_token", "theme_access_token"];
    for (const table of expected) {
      check(`表存在：${table}`, names.includes(table));
    }

    // 本轮新增的列与索引
    const scopeCol = await pool.query(
      "select column_name, column_default from information_schema.columns where table_name='theme_access_token' and column_name='scope'"
    );
    check("0014：theme_access_token.scope 已加", scopeCol.rows.length === 1,
      scopeCol.rows[0]?.column_default ?? "");

    const indexes = await pool.query(
      "select indexname from pg_indexes where tablename in ('ai_usage','oauth_authorization_code','oauth_token')"
    );
    const indexNames = indexes.rows.map((r: { indexname: string }) => r.indexname);
    check("0015：ai_usage.created_at 索引", indexNames.some((n) => n.includes("created_at")));
    check("0015：oauth_authorization_code.expires_at 索引", indexNames.some((n) => n.includes("expires_at")));

    // ---------- 2. 并发额度占用（按功能分档的真路径） ----------
    console.log("\n[2] 免费额度占用的并发封顶（真实多连接）");
    const { resetDbForTests } = await import("../db");
    resetDbForTests(db);

    const now = new Date();
    await db.insert(
      (await import("../db/schema")).user
    ).values({
      id: "pg-user",
      name: "PG 用户",
      email: "pg@example.com",
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    // 额度改造之后，真源是 ai_feature_quota（按功能分档）。
    // 这里必须测**新路径**：老计数器 user.ai_requests_used 已不参与判定。
    const { tryConsumeFeatureQuota, refundAiUsage } = await import("../lib/ai-usage-core");
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        tryConsumeFeatureQuota({
          userId: "pg-user",
          feature: "generate-theme",
          quota: 5,
          modelId: "test-model",
        })
      )
    );
    const succeeded = results.filter(Boolean).length;
    check("12 个并发请求只成功 5 个", succeeded === 5, `实际成功 ${succeeded}`);

    const quotaRow = await pool.query(
      'select used from ai_feature_quota where user_id = $1 and feature = $2',
      ["pg-user", "generate-theme"]
    );
    check("分档计数器 = 5", Number(quotaRow.rows[0]?.used) === 5, `实际 ${quotaRow.rows[0]?.used}`);

    const usageRows = await pool.query(
      'select count(*)::int as c from ai_usage where user_id = $1', ["pg-user"]
    );
    check("用量行数 = 5", Number(usageRows.rows[0]?.c) === 5, `实际 ${usageRows.rows[0]?.c}`);

    // ---------- 3. 退款幂等 ----------
    console.log("\n[3] 退款在真实 PG 上幂等");
    const first = await db
      .select()
      .from((await import("../db/schema")).aiUsage)
      .where((await import("drizzle-orm")).eq((await import("../db/schema")).aiUsage.userId, "pg-user"))
      .limit(1);
    const usageId = first[0]?.id as string;

    check("首次退款成功", (await refundAiUsage("pg-user", usageId)) === true);
    const afterRefund = await pool.query(
      'select used from ai_feature_quota where user_id = $1 and feature = $2',
      ["pg-user", "generate-theme"]
    );
    check("分档计数器回到 4", Number(afterRefund.rows[0]?.used) === 4,
      `实际 ${afterRefund.rows[0]?.used}`);

    check("重复退款无效", (await refundAiUsage("pg-user", usageId)) === false);
    const afterSecond = await pool.query(
      'select used from ai_feature_quota where user_id = $1 and feature = $2',
      ["pg-user", "generate-theme"]
    );
    check("分档计数器仍为 4（没被减成负数）", Number(afterSecond.rows[0]?.used) === 4,
      `实际 ${afterSecond.rows[0]?.used}`);

    // ---------- 4. 退款期间并发占用不超用 ----------
    console.log("\n[4] 退款与并发占用交错时仍不超用");
    const mixed = await Promise.all([
      refundAiUsage("pg-user", usageId),
      ...Array.from({ length: 8 }, () =>
        tryConsumeFeatureQuota({
          userId: "pg-user",
          feature: "generate-theme",
          quota: 5,
          modelId: "test-model",
        })
      ),
    ]);
    const consumed = mixed.slice(1).filter(Boolean).length;
    const finalQuota = await pool.query(
      'select used from ai_feature_quota where user_id = $1 and feature = $2',
      ["pg-user", "generate-theme"]
    );
    const finalValue = Number(finalQuota.rows[0]?.used);
    check("分档计数器始终在 [0, 5] 区间", finalValue >= 0 && finalValue <= 5, `最终 ${finalValue}`);
    check("并发占用没有超限", consumed <= 5, `成功 ${consumed}`);
  } finally {
    await close();
    await pg.stop();
  }

  console.log(
    failures === 0
      ? "\n[real-pg] 全部通过"
      : `\n[real-pg] 有 ${failures} 项失败`
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  // embedded-postgres 的失败常常只给一个 undefined，
  // 真正的原因在它自己的日志里。这里把已知的环境限制讲清楚，
  // 免得下一个人以为是代码问题。
  const message = error instanceof Error ? error.message : String(error);
  console.error("[real-pg] 运行失败：", message || "(无错误信息)");
  if (pgErrors.length > 0) {
    // 只挑真正说明问题的行，避免把 initdb 的全量日志刷出来
    const fatal = pgErrors
      .join("")
      .split(/\r?\n/)
      .filter((line) => /FATAL|ERROR|could not|HINT|DETAIL/.test(line))
      .slice(-6);
    if (fatal.length > 0) {
      console.error("[real-pg] PostgreSQL 报出的关键行：");
      for (const line of fatal) console.error("        " + line.trim());
    }
  }

  if (message.includes("shared memory segment") || message.includes("error code 1314")) {
    console.error(
      "[real-pg] 这台机器的会话不允许创建 Windows 共享内存段" +
        "（PostgreSQL 的 initdb 阶段就会失败）。\n" +
        "        验证请放到 CI 上跑（ubuntu-latest）：\n" +
        "          npm run verify:real-pg"
    );
  }
  process.exit(1);
});
