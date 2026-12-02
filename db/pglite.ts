import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";

/**
 * 本地嵌入式 Postgres（PGlite）。
 *
 * 只在 Node 运行时使用：由 instrumentation.ts 在服务启动时调用，
 * 以及 scripts/ensure-pglite.ts 在跑迁移时调用。
 * 绝不能被 db/index.ts 静态 import —— 那条链会经 lib/auth.ts 进入 middleware 的 Edge 运行时，
 * 而 PGlite 依赖 wasm 与 Node 模块，在 Edge 里不可用。
 */

export function isPgliteUrl(url: string | undefined | null): boolean {
  return typeof url === "string" && url.startsWith("pglite:");
}

/**
 * PGlite 数据目录（**绝对路径**）。
 *
 * R-11：原来这里返回的是相对路径（"./.pglite"），实际解析依赖 process.cwd()。
 * 于是换一个启动目录（systemd / pm2 / 从子目录跑）就会**静默得到一个空库**——
 * 用户看到的是「我的主题全没了」，而不是任何报错。仓库自己的日志里
 * 打印过 INIT_CWD，正是因为「账号消失了」这个症状最难查。
 *
 * 现在：
 * - 相对路径按 INIT_CWD（npm 注入的「从哪启动的」）解析成绝对路径，
 *   再退回 cwd——从哪个子目录启动都指向同一个库；
 * - 绝对路径原样使用。
 */
export function pgliteDataDir(url: string): string {
  const dir = url.slice("pglite:".length).trim();
  const base = process.env.INIT_CWD || process.cwd();
  return dir.length > 0 ? path.resolve(base, dir) : path.resolve(base, ".pglite");
}

export function openPglite(url: string, options: { create?: boolean } = {}) {
  const dir = pgliteDataDir(url);

  // 目录不存在时**报错**而不是新建：新建出来的是空库，
  // 正是这个缺陷要消灭的东西（用户以为主题丢了，实际是连到了新库）。
  // 初始化由 npm run db:migrate:pglite 负责，那条路径传 create=true。
  if (!existsSync(dir)) {
    if (options.create) {
      // 由 ensure-pglite 显式要求创建
      mkdirSync(dir, { recursive: true });
    } else {
      throw new Error(
        `PGlite 数据目录不存在：${dir}\n` +
          "这通常意味着启动目录变了、或库还没初始化。先跑 `npm run db:migrate:pglite`，" +
          "或把 DATABASE_URL 指向一个已存在的目录。"
      );
    }
  }

  const client = new PGlite(dir);
  const db = drizzle({ client });
  return { client, db };
}
