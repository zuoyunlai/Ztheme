import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";

let _db: NeonHttpDatabase | null = null;

type GlobalRef = typeof globalThis & {
  __tweakcnDb?: NeonHttpDatabase;
};

const globalRef = globalThis as GlobalRef;

export const db = new Proxy({} as NeonHttpDatabase, {
  get(_target, prop) {
    if (!_db) {
      // 本地 pglite 由 instrumentation.ts 在 Node 启动时挂到 globalThis（Edge 下不存在）
      if (globalRef.__tweakcnDb) {
        _db = globalRef.__tweakcnDb;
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
        _db = drizzle({ client: neon(url) });
        globalRef.__tweakcnDb = _db;
      }
    }
    return (_db as any)[prop];
  },
});
