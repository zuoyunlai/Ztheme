import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";

/**
 * 本地嵌入式 Postgres（PGlite）。
 *
 * 只在 Node 运行时使用：由 instrumentation.ts 在服务启动时调用，
 * 以及 scripts/ensure-pglite.ts 在跑迁移时调用。
 * 绝不能被 db/index.ts 静态 import —— 那条链会经 lib/auth.ts 进入 middleware 的 Edge 运行时，
 * 而 PGlite 依赖 wasm 与 Node 模块，在 Edge 里不可用。
 *
 * ⚠️ 本文件**不要 import 任何 node: 内置模块**（node:fs / node:path 都不行）。
 *
 * instrumentation.ts 会动态 import 这里，但 Turbopack 的静态分析仍会把它
 * 拖进 **Edge Instrumentation** 的依赖图；那个变体里任何 node: 引用都会被
 * 判为 "A Node.js module is loaded ... not supported in the Edge Runtime"，
 * 构建期直接红（2026-12-02 踩过一次：给这里加 node:fs 检目录 + node:path
 * 拼绝对路径，tsc 与 verify 全绿，只有 `next build` 拦住了）。
 *
 * 所以路径拼接是手写的字符串操作，目录检查在调用方做。
 */

export function isPgliteUrl(url: string | undefined | null): boolean {
  return typeof url === "string" && url.startsWith("pglite:");
}

/** 是不是绝对路径（Windows 盘符 / POSIX 根 / UNC）。 */
function isAbsolutePath(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("/") || p.startsWith("\\\\");
}

/** 拼接路径。刻意不用 node:path —— 见上面的说明。 */
function joinPath(base: string, relative: string): string {
  const separator = base.includes("\\") ? "\\" : "/";
  const cleanBase = base.replace(/[\\/]+$/, "");
  const cleanRelative = relative.replace(/^[\\/]+/, "");
  return `${cleanBase}${separator}${cleanRelative}`;
}

/**
 * PGlite 数据目录（**绝对路径**）。
 *
 * 相对路径按 INIT_CWD（npm 注入的「从哪启动的」）解析，再退回 cwd——
 * 从哪个子目录启动都指向同一个库。以前返回相对路径、实际解析依赖 cwd，
 * 换个启动目录就静默得到一个空库（用户看到的是「我的主题全没了」）。
 */
export function pgliteDataDir(url: string): string {
  const dir = url.slice("pglite:".length).trim();
  // 用 globalThis.process 取 cwd，而不是直接写 process.cwd()：
  // instrumentation 会被同时编进 Edge 变体，Turbopack 对 `process.cwd`
  // 做静态检查并误报；运行期这里只会在 Node 侧执行。
  const runtimeProcess = (globalThis as typeof globalThis & {
    process?: { cwd?: () => string };
  }).process;
  const base = process.env.INIT_CWD || runtimeProcess?.cwd?.() || ".";
  if (dir.length === 0) return joinPath(base, ".pglite");
  return isAbsolutePath(dir) ? dir : joinPath(base, dir);
}

/**
 * 打开 PGlite。
 *
 * 目录必须已存在——调用方负责创建（见 scripts/ensure-pglite.ts）。
 * 这里不再自己建：静默建出来的是空库，正是要消灭的那个症状。
 */
export function openPglite(url: string) {
  const dir = pgliteDataDir(url);
  const client = new PGlite(dir);
  const db = drizzle({ client });
  return { client, db };
}
