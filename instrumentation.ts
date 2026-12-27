import * as Sentry from "@sentry/nextjs";

import { reportEnv } from "@/lib/env";
import { createLogger } from "@/lib/logger";
import { SITE_URL, siteUrlError } from "@/lib/site";

const logger = createLogger("instrumentation");

export const onRequestError = Sentry.captureRequestError;

/**
 * Next.js 启动钩子（Node 运行时执行一次）。
 *
 * 两条路径，都只做一件事：在 Node 侧把连接建好、跑完迁移，挂到 globalThis，
 * 让 db/index.ts 直接复用——避免把 pglite（wasm）或 pg（node:net）带进
 * middleware 的 Edge 依赖图。
 *
 *   DATABASE_URL=pglite:./.pglite        本地嵌入式库，开发用
 *   DATABASE_URL=postgres://…            真实 Postgres（自建/云/本地/Neon 直连）
 *
 * 其他形式（例如 Neon 的 HTTP 驱动）不在这里处理，留给 db/index.ts。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }

  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // 构建阶段不跑体检：build 环境的变量与运行时不同，日志会误导
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    const envResult = reportEnv();
    // 生产必需项缺失（数据库、签名密钥、支付宝缺对外地址等）直接退出：
    // 带着缺失配置继续跑，表现是「每个请求 500」或权益永远到不了账，
    // 编排器却因为进程还活着而不重启，问题更难发现。
    if (process.env.NODE_ENV === "production" && envResult.errors.length > 0) {
      exitWithFatal(
        "生产环境配置不完整：" +
          envResult.errors.map((issue) => `${issue.key}（${issue.message}）`).join("；")
      );
      return;
    }
  }

  // 构建阶段不连库。
  //
  // R-11：构建只需要「能通过类型与渲染的值」，不需要真实数据库连接。
  // 改动前构建期仍会跑 bootstrapDatabase，于是
  //   - CI 用 pglite:./.pglite → 构建期真的开库跑迁移（副作用，且依赖目录存在）
  //   - Docker 用假 postgres 连接串 → 两边语义不一致
  // 跳过之后，两边都能用同一个惰性占位值，构建期不再碰库。
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // 生产环境站点地址守卫：localhost 会让 sitemap、robots、canonical 与 OG 图
  // 整站指向本机，搜索引擎直接判定不可达。与 pglite 守卫一样直接退出，
  // 不让进程带着错误地址继续提供服务。本地/CI 验证可显式放开。
  const allowLocalSite = process.env.ZTHEME_ALLOW_LOCAL_SITE_URL === "1";
  const siteError = siteUrlError(SITE_URL, process.env.NODE_ENV, allowLocalSite);
  if (siteError) {
    exitWithFatal(siteError);
    return;
  }

  const url = process.env.DATABASE_URL;
  if (!url) return;

  // 生产构建 + pglite 是跑不通的组合：打包后动态 import 的路径会变成 URL 对象，
  // instrumentation 加载时抛 ERR_INVALID_ARG_TYPE，栈里完全看不出原因。
  // 与其让人排查半小时，不如在启动第一秒就说清楚。
  // 实测：即便绕过这个守卫，pglite 在 next start 下也起不来
  // （先是 "path must be string... Received an instance of URL"，再是 "instantiateWasm is not a function"），
  // 所以这里直接拦死，不提供"假开关"。
  // 这个守卫放在 try 外：它是可自行修复的配置错误，不必每次重启都占用一条 Sentry 事件。
  if (url.startsWith("pglite:") && process.env.NODE_ENV === "production") {
    const message =
      "生产环境不能用 pglite：请把 DATABASE_URL 指向真实 Postgres（本地开发请用 npm run dev）。";
    // 直接退出，而不是 throw。
    // throw 会被 Next 降级成「instrumentation 加载失败、每个请求 500」：
    // 进程仍活着、健康检查还能过，编排器不会重启它，运维只看到一片 500。
    // 退出 1 能让容器/进程管理器立刻暴露问题（实测：原先 14 条重复错误 + 全站 500）。
    exitWithFatal(message);
    return;
  }

  try {
    await bootstrapDatabase(url);
  } catch (error) {
    // 启动期失败不经过 onRequestError，这里单独上报后再抛，交给进程退出
    Sentry.captureException(error, { extra: { stage: "database-bootstrap" } });
    throw error;
  }

  // R-08：启动后清一次过期数据（授权码、令牌、用量流水、已吊销的 PAT）。
  // 动态 import：instrumentation 会被编进 Edge 变体，静态引入清理逻辑会把它
  // 拖进 Edge 依赖图。清理失败不影响启动——过期数据只是体积问题，不是功能问题。
  try {
    const { runStartupCleanup, schedulePeriodicCleanup } = await import("./lib/cleanup-expired");
    await runStartupCleanup();
    schedulePeriodicCleanup();
  } catch (error) {
    logger.warn("启动清理未执行（不影响启动）", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * 不可自行恢复的配置错误：打印后退出进程。
 *
 * 不能直接写 process.exit：instrumentation 会被 Edge 变体静态检查误报；
 * 取运行期引用即可，Edge 变体在更早的 NEXT_RUNTIME 守卫就返回了。
 */
function exitWithFatal(message: string): void {
  console.error("[fatal] " + message);
  const runtimeProcess = (globalThis as typeof globalThis & {
    process?: { exit?: (code: number) => void };
  }).process;
  runtimeProcess?.exit?.(1);
}

async function bootstrapDatabase(url: string) {
  const globalRef = globalThis as typeof globalThis & {
    __zthemeDb?: unknown;
    __zthemePglite?: unknown;
    __zthemePool?: unknown;
  };

  if (!url.startsWith("pglite:")) {
    const { isPostgresUrl, openPostgres, describePostgresUrl, migratePostgresWithLock } =
      await import("./db/postgres");
    if (!isPostgresUrl(url)) return;

    if (globalRef.__zthemeDb) return;

    const { db, pool } = openPostgres(url);

    // 迁移放在启动时跑：本地开发与单实例部署都省一步；多实例并发部署可设 ZTHEME_AUTO_MIGRATE=0 自己跑。
    if (process.env.ZTHEME_AUTO_MIGRATE !== "0") {
      await migratePostgresWithLock(pool, db);
    }

    globalRef.__zthemeDb = db;
    globalRef.__zthemePool = pool;

    let userCount = "?";
    try {
      const res = await pool.query('select count(*)::int as c from "user"');
      userCount = String(res.rows[0]?.c ?? "?");
    } catch {
      userCount = "未迁移";
    }
    console.log(
      "[db] Postgres 已连上：" + describePostgresUrl(url) + "，账号 " + userCount + " 个"
    );
    return;
  }

  if (globalRef.__zthemeDb) return;

  const { openPglite, pgliteDataDir } = await import("./db/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");

  // 目录检查。
  //
  // ⚠️ 这里**不能**写 `import("node:fs")`：instrumentation.ts 会被编进
  // Edge 变体，而 Turbopack 对那个变体里的任何 node:fs 引用都是零容忍的
  // （动态 import 也算，构建期报 "Ecmascript file had an error"）。
  // `process.getBuiltinModule("fs")` 是运行期取模块，参数只是普通字符串，
  // 打包器不会把它当成模块引用——这是绕过该限制的标准做法。
  const dataDir = pgliteDataDir(url);
  const getBuiltin = (
    process as unknown as { getBuiltinModule?: (id: string) => unknown }
  ).getBuiltinModule;
  if (getBuiltin) {
    const fs = getBuiltin("fs") as { existsSync: (p: string) => boolean };
    if (!fs.existsSync(dataDir)) {
      throw new Error(
        "PGlite 数据目录不存在：" +
          dataDir +
          "\n这通常意味着启动目录变了、或库还没初始化。" +
          "先跑 `npm run db:migrate:pglite`，或把 DATABASE_URL 指向已存在的目录。"
      );
    }
  }

  const { client, db } = openPglite(url);
  await migrate(db as never, { migrationsFolder: "./drizzle" });

  globalRef.__zthemeDb = db;
  globalRef.__zthemePglite = client;
  // 启动就把「连的是哪个库、里面有几个账号」打出来：
  // 换启动目录会静默得到一个空库，账号「消失」时这一行是最快的判据
  let userCount = "?";
  try {
    const res = await (
      client as unknown as { query: (q: string) => Promise<{ rows: { c: number }[] }> }
    ).query('select count(*)::int as c from "user"');
    userCount = String(res.rows[0]?.c ?? "?");
  } catch {
    userCount = "未迁移";
  }
  // 这里不写 process.cwd()：instrumentation 会被 Next 同时编进 Edge 变体，
  // 即便有 NEXT_RUNTIME 守卫，静态分析仍会报「Node.js API not supported in Edge Runtime」，
  // 每次启动刷一屏噪声。INIT_CWD（npm 注入）就是「从哪个目录启动的」，诊断价值一样。
  const bootDir = process.env.INIT_CWD || process.env.PWD || ".";
  console.log(
    "[db] PGlite 已就绪：" +
      bootDir.replace(/\\/g, "/") +
      "/" +
      pgliteDataDir(url).replace(/^\.\//, "") +
      "，账号 " +
      userCount +
      " 个"
  );
}
