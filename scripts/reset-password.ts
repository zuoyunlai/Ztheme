import { config } from "dotenv";
import { connect } from "node:net";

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
 * 本地改密码（忘记密码 / 账号锁死时的唯一自助出口）。
 *
 * 用法（**先停掉 npm run dev**，PGlite 是单进程文件库，两个进程同时开会损坏数据）：
 *   npm run db:reset-password <邮箱> <新密码>
 *
 * 它做三件事：把 credential 账号的密码换成新哈希、删掉该用户所有会话（强制重新登录）、
 * 打印结果。不改其它任何字段。
 */
async function main() {
  const [email, password] = process.argv.slice(2);

  if (!email || !password) {
    console.error("用法：npm run db:reset-password <邮箱> <新密码>");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("[reset] 密码至少 8 位");
    process.exit(1);
  }

  // 服务在跑时拒绝执行：两个进程同时打开同一个 PGlite 目录会损坏 WAL
  if (await portInUse()) {
    console.error("[reset] 3001 端口已被监听（dev server 在跑或正在启动），请先停掉再重置");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith("pglite:")) {
    console.error("[reset] 只支持本地 pglite 库（DATABASE_URL=pglite:...）");
    process.exit(1);
  }

  const { hashPassword } = await import("better-auth/crypto");
  const { openPglite } = await import("../db/pglite");

  const { client } = openPglite(url);
  try {
    const user = await client.query<{ id: string }>('select id from "user" where lower(email) = lower($1)', [
      email,
    ]);
    const userId = user.rows[0]?.id;
    if (!userId) {
      console.error("[reset] 找不到该邮箱的账号：" + email);
      process.exit(1);
    }

    const hash = await hashPassword(password);
    const updated = await client.query(
      `update account set password = $1, updated_at = now()
       where user_id = $2 and provider_id = 'credential'`,
      [hash, userId]
    );

    if ((updated as { affectedRows?: number }).affectedRows === 0) {
      console.error("[reset] 该账号没有密码登录方式（可能只绑了 OAuth），未改动");
      process.exit(1);
    }

    await client.query("delete from session where user_id = $1", [userId]);

    console.log("[reset] 已重置：" + email);
    console.log("[reset] 旧会话已清除，请用新密码重新登录：" + "http://127.0.0.1:3001");
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("[reset] 失败：" + (err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
