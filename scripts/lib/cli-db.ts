/**
 * 独立 CLI 脚本的数据库句柄初始化。
 *
 * Next 应用由 instrumentation.ts 在启动时把连接挂到 globalThis.__zthemeDb；
 * 独立脚本（npm run db:cleanup / refund:order 等）不经过 Next 启动，
 * 不初始化就会撞上「Postgres 连接尚未建立」或「PGlite 尚未初始化」。
 * 这里按 DATABASE_URL 的形态二选一，并顺带加载 .env.local（与 admin/subscription 一致）。
 */
import { config } from "dotenv";

config({ path: ".env.local" });

type GlobalRef = typeof globalThis & { __zthemeDb?: unknown };

export type CliDbHandle = { close: () => Promise<void> };

export async function openCliDatabase(url: string | undefined): Promise<CliDbHandle> {
  if (!url) {
    throw new Error("DATABASE_URL 未设置：请在 .env.local 或环境变量中配置");
  }

  const globalRef = globalThis as GlobalRef;

  if (url.startsWith("pglite:")) {
    const { openPglite } = await import("../../db/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const opened = openPglite(url);
    await migrate(opened.db as never, { migrationsFolder: "./drizzle" });
    globalRef.__zthemeDb = opened.db;
    const client = opened.client as unknown as { close: () => Promise<void> };
    return { close: () => client.close() };
  }

  if (/^postgres(ql)?:\/\//.test(url)) {
    const { openPostgres } = await import("../../db/postgres");
    const opened = openPostgres(url);
    globalRef.__zthemeDb = opened.db;
    return { close: opened.close };
  }

  throw new Error(
    "不支持的 DATABASE_URL：" + url.split(":")[0] + "。只支持 pglite: 与 postgres://"
  );
}
