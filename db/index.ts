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
            "Postgres 连接尚未建立：真实 Postgres 走 TCP，只在 Node 运行时可用（由 instrumentation.ts 启动时注册）。Edge 运行时（middleware.ts）不应访问数据库。"
          );
        }
        throw new Error(
          "不支持的 DATABASE_URL：" +
            url.split(":")[0] +
            "。只支持 pglite: 与 postgres://，且必须由 instrumentation.ts 在 Node 启动时建立连接。"
        );
      }
    }
    return (_db as unknown as Record<PropertyKey, unknown>)[prop];
  },
});
