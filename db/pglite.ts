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

export function pgliteDataDir(url: string): string {
  const dir = url.slice("pglite:".length).trim();
  return dir.length > 0 ? dir : "./.pglite";
}

export function openPglite(url: string) {
  const client = new PGlite(pgliteDataDir(url));
  const db = drizzle({ client });
  return { client, db };
}
