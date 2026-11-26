/**
 * Next.js 启动钩子（Node 运行时执行一次）。
 * 本地用 pglite 时：打开嵌入式库、跑 drizzle 迁移、把连接挂到 globalThis，
 * 让 db/index.ts 直接复用，避免把 wasm 驱动带进 Edge middleware 的依赖图。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith("pglite:")) return;

  // 生产构建 + pglite 是跑不通的组合：打包后动态 import 的路径会变成 URL 对象，
  // instrumentation 加载时抛 ERR_INVALID_ARG_TYPE，栈里完全看不出原因。
  // 与其让人排查半小时，不如在启动第一秒就说清楚。
  // 实测：即便绕过这个守卫，pglite 在 next start 下也起不来
  // （先是 "path must be string... Received an instance of URL"，再是 "instantiateWasm is not a function"），
  // 所以这里直接拦死，不提供"假开关"。
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "生产环境不能用 pglite：请把 DATABASE_URL 指向真实 Postgres（本地开发请用 npm run dev）。"
    );
  }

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
  // 启动就把「连的是哪个库、里面有几个账号」打出来：
  // 换启动目录会静默得到一个空库，账号「消失」时这一行是最快的判据
  const { resolve } = await import("node:path");
  let userCount = "?";
  try {
    const res = await (client as unknown as { query: (q: string) => Promise<{ rows: { c: number }[] }> }).query(
      "select count(*)::int as c from \"user\""
    );
    userCount = String(res.rows[0]?.c ?? "?");
  } catch {
    userCount = "未迁移";
  }
  console.log("[db] PGlite 已就绪：" + resolve(process.cwd(), pgliteDataDir(url)) + "，账号 " + userCount + " 个");
}
