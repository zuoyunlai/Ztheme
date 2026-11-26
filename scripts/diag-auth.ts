import { config } from "dotenv";
import { connect } from "node:net";
import { resolve } from "node:path";

config({ path: ".env.local" });

/** 端口是否已被监听（TCP，不看 HTTP 状态）。
 * 用 HTTP GET 判断「dev 在不在跑」不可靠：next dev 启动时先占端口、后能响应，
 * 那段时间 GET 会超时 → 误判成「没在跑」→ 两个进程同时开 PGlite 目录。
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

/**
 * 登录体检：回答「我的账号还在不在 / 数据库到底连的哪一个 / 为什么登录不进去」。
 *
 * 用法（**先停掉 npm run dev**，PGlite 是单进程文件库）：
 *   npm run diag:auth                     # 只报库与全局状态
 *   npm run diag:auth zuoyunlai@outlook.com  # 再查这个邮箱存不存在、有没有密码、会话还活着吗
 *
 * 设计成只读：不建表、不改数据、不打印任何哈希或密钥。
 */
async function main() {
  const email = process.argv[2];
  const url = process.env.DATABASE_URL;

  // 服务在跑时 PGlite 被独占，硬开有损坏 WAL 的风险
  if (await portInUse()) {
    console.error("[diag] 3001 端口已被监听（dev server 在跑，或正在启动），请先停掉再跑体检");
    process.exit(1);
  }

  console.log("[diag] DATABASE_URL = " + (url ?? "（未设置）"));
  if (!url || !url.startsWith("pglite:")) {
    console.log("[diag] 不是本地 pglite 库，直接去数据库里看 user / session 两张表即可");
    return;
  }

  const { openPglite, pgliteDataDir } = await import("../db/pglite");
  const dir = pgliteDataDir(url);
  console.log("[diag] 库目录 = " + resolve(process.cwd(), dir) + "（相对路径按启动目录解析，换了目录就是另一个空库）");
  console.log("[diag] BETTER_AUTH_URL = " + (process.env.BETTER_AUTH_URL ?? "（未设置）"));
  console.log("[diag] BETTER_AUTH_SECRET = " + (process.env.BETTER_AUTH_SECRET ? "已设置（会话可跨重启）" : "未设置（每次重启会话都会失效）"));

  const { client } = openPglite(url);
  try {
    const users = await client.query<{ id: string; email: string; created_at: string }>(
      'select id, email, created_at from "user" order by created_at'
    );
    console.log("[diag] user 表共 " + users.rows.length + " 个账号：");
    for (const row of users.rows) {
      console.log("        - " + row.email + "（" + row.created_at + "）");
    }

    const sessions = await client.query<{ c: number; latest: string | null }>(
      "select count(*)::int as c, max(expires_at)::text as latest from session"
    );
    console.log("[diag] 有效会话 " + sessions.rows[0]?.c + " 个，最晚过期 " + (sessions.rows[0]?.latest ?? "-"));

    if (!email) {
      console.log("[diag] 想看某个邮箱：npm run diag:auth <邮箱>");
      return;
    }

    const target = users.rows.find((row) => row.email.toLowerCase() === email.toLowerCase());
    if (!target) {
      console.log("[diag] 库里没有 " + email + " —— 这个账号确实不存在（要么换了库目录，要么当时没建成）");
      return;
    }

    const account = await client.query<{ provider_id: string; has_password: boolean }>(
      "select provider_id, password is not null as has_password from account where user_id = $1",
      [target.id]
    );
    console.log("[diag] " + email + " 存在，id = " + target.id);
    for (const row of account.rows) {
      console.log("        provider=" + row.provider_id + "，有密码=" + (row.has_password ? "是" : "否"));
    }
    if (!account.rows.some((row) => row.provider_id === "credential" && row.has_password)) {
      console.log("[diag] 该账号没有密码登录方式 → 只能用第三方登录，或先跑 db:reset-password 设一个");
    }
  } finally {
    await (client as unknown as { close: () => Promise<void> }).close();
  }
}

main().catch((err) => {
  console.error("[diag] 失败：" + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
