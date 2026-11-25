/**
 * Next.js 启动钩子（Node 运行时执行一次）。
 * 本地用 pglite 时：打开嵌入式库、跑 drizzle 迁移、把连接挂到 globalThis，
 * 让 db/index.ts 直接复用，避免把 wasm 驱动带进 Edge middleware 的依赖图。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith("pglite:")) return;

  const globalRef = globalThis as typeof globalThis & {
    __zthemeDb?: unknown;
    __zthemePglite?: unknown;
  };
  if (globalRef.__zthemeDb) return;

  const { openPglite, pgliteDataDir } = await import("./db/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");

  const { client, db } = openPglite(url);
  await migrate(db as never, { migrationsFolder: "./drizzle" });

  globalRef.__zthemeDb = db;
  globalRef.__zthemePglite = client;
  console.log("[db] PGlite 已就绪：" + pgliteDataDir(url));
}
