import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * ztheme render —— 薄转发入口（方案 Q2 已拍板）。
 *
 * 渲染运行器与 Playwright 依赖在独立 npm 包 `ztheme-render` 里；主 CLI 不硬依赖
 * Playwright、不复制渲染判定。这个命令只做三件事：
 *   1. 找得到 ztheme-render（同仓 render/ 或已安装/cwd 可解析）→ 交给它的 runCli；
 *   2. 找不到 → 打印准确的 `npx ztheme-render@0.1.0 …` 命令并以 exit 2 退出（不假装成功）；
 *   3. 参数原样透传，退出码沿用 ztheme-render 的 0/1/2。
 */
const RENDER_VERSION = "0.1.0";

function siblingRenderer() {
  try {
    const here = fileURLToPath(import.meta.url);
    const candidate = resolve(here, "..", "..", "..", "render", "src", "cli.mjs");
    if (existsSync(candidate)) return candidate;
  } catch {
    /* ignore */
  }
  return null;
}

async function resolveRenderer() {
  const envDir = process.env.ZTHEME_RENDER_DIR;
  if (envDir) {
    for (const rel of ["src/cli.mjs", "render/src/cli.mjs"]) {
      const p = join(envDir, rel);
      if (existsSync(p)) return pathToFileURL(p).href;
    }
  }
  const sibling = siblingRenderer();
  if (sibling) return pathToFileURL(sibling).href;
  try {
    const require = createRequire(join(process.cwd(), "package.json"));
    const resolved = require.resolve("ztheme-render");
    return pathToFileURL(resolved).href;
  } catch {
    /* not installed */
  }
  try {
    const resolved = import.meta.resolve("ztheme-render");
    return resolved;
  } catch {
    /* not installed */
  }
  return null;
}

export const renderCommand = async () => {
  const rawArgs = process.argv.slice(2); // e.g. ["render", "--profile", "cjk", ...]
  const forwarded = rawArgs.slice(1); // drop "render"
  const entry = await resolveRenderer();
  if (!entry) {
    console.error("ztheme render 需要独立渲染包 ztheme-render（Playwright 依赖不在主 CLI 里）。");
    console.error("请运行：");
    console.error("  npx ztheme-render@" + RENDER_VERSION + (forwarded.length ? " " + forwarded.join(" ") : ""));
    console.error("或先安装：npm i -D ztheme-render && npx playwright install chromium");
    process.exitCode = 2;
    return;
  }
  const mod = await import(entry);
  if (typeof mod.runCli !== "function") {
    console.error("ztheme-render 版本不匹配：入口没有 runCli（需要 ztheme-render >= " + RENDER_VERSION + "）");
    process.exitCode = 2;
    return;
  }
  await mod.runCli(forwarded);
};
