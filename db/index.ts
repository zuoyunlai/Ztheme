import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/**
 * 运行时数据库类型。
 *
 * 实际只有两种驱动会被挂到 globalThis：
 * - 本地/测试：PGlite
 * - 真实 Postgres：node-postgres（TCP，包括 Neon 的 postgres:// 连接串）
 *
 * 两者都实现 PgDatabase 的查询与事务 API，所以这里用 node-postgres 的类型
 * 作为统一视图。不再把 neon-http 的 NeonHttpDatabase 当公共类型：它的
 * transaction() 在运行时直接抛错（"No transactions support in neon-http
 * driver"），类型上却继承自 PgDatabase，容易让人误以为事务可用。
 */
export type AppDatabase = NodePgDatabase;

/** 事务对象与 db 共用查询入口，需要复用的查询函数收这个最小接口。 */
export type DbExecutor = Pick<AppDatabase, "select" | "execute">;

let _db: AppDatabase | null = null;

type GlobalRef = typeof globalThis & {
  __zthemeDb?: AppDatabase;
};

const globalRef = globalThis as GlobalRef;

export const db = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    if (!_db) {
      // 本地 pglite 由 instrumentation.ts 在 Node 启动时挂到 globalThis（Edge 下不存在）
      if (globalRef.__zthemeDb) {
        _db = globalRef.__zthemeDb;
      } else {
        const url = process.env.DATABASE_URL;
        if (!url) {
          throw new Error(
            "DATABASE_URL is not set. Database features are disabled in local development without a database."
          );
        }
        // 本地嵌入式库（pglite:）只能在 Node 运行时访问；Edge middleware 不要走到这里
        if (url.startsWith("pglite:")) {
          throw new Error(
            "pglite 数据库尚未初始化：它只在 Node 运行时可用（由 instrumentation.ts 启动时注册），Edge 运行时（middleware.ts）不应访问数据库。"
          );
        }
        // 真实 Postgres 走 TCP（pg 驱动），同样由 instrumentation 在 Node 侧建好连接；
        // 走到这里说明是 Edge 运行时或者 instrumentation 没跑起来。
        if (/^postgres(ql)?:\/\//.test(url)) {
          throw new Error(
            "Postgres 连接尚未建立：真实 Postgres 走 TCP，只在 Node 运行时可用（由 instrumentation.ts 启动时注册），Edge 运行时（middleware.ts）不应访问数据库。"
          );
        }
        throw new Error(
          "不支持的 DATABASE_URL：" +
            url.split(":")[0] +
            "。只支持 pglite: 与 postgres://，且必须由 instrumentation.ts 在 Node 运行时建立连接。"
        );
      }
    }
    return (_db as unknown as Record<PropertyKey, unknown>)[prop];
  },
});

/**
 * 重置已缓存的数据库句柄。
 *
 * **仅供测试使用。**
 *
 * 为什么需要它：上面的 Proxy 一旦解析过，就把第一个访问到的实例**永久**
 * 缓存进模块级 `_db`。同一进程内换实例（比如第一个用例用 PGlite、第二个
 * 想用真实 Postgres）会让后续查询继续打到已关闭的连接上，报
 * "PGlite is closed" —— 看起来像业务 bug，其实是测试基础设施的问题。
 *
 * 生产路径永远不需要它：进程启动时注册一次，之后不变。
 *
 * 用法：
 *   const { resetDbForTests } = await import("../db");
 *   resetDbForTests(database);
 */
export function resetDbForTests(next?: unknown): void {
  // 参数故意放宽成 unknown：这个函数**仅供测试使用**，而测试里会轮流用
  // PGlite 的 drizzle 实例与 node-postgres 的 drizzle 实例——两者的类型不同
  // （PgliteDatabase vs NodePgDatabase），收窄成 AppDatabase 会让
  // 「用 PGlite 的测试」根本编译不过。
  _db = (next as AppDatabase | undefined) ?? null;
  if (next) {
    globalRef.__zthemeDb = next as AppDatabase;
  } else {
    delete globalRef.__zthemeDb;
  }
}
