#!/usr/bin/env node
/**
 * check:a11y-themes —— 42 套内置主题 × 亮暗的对比度/点击目标矩阵，严格模式跑。
 *
 * 为什么单独一个脚本而不是在 package.json 里写 `A11Y_STRICT=1 playwright …`：
 * npm scripts 在 Windows 上默认由 cmd.exe 执行，`VAR=1 cmd` 的写法不生效；
 * 这里用 Node 设环境变量再拉起 Playwright，本地与 CI 同一条命令。
 *
 * 端口：未显式给 A11Y_BASE_URL / A11Y_PORT 时，先向系统要一个空闲端口，
 * 交给 Playwright 自起的专用 dev（见 playwright.config.ts）。这样主 dev 占着
 * 3001、或 3001 被系统保留（Windows 常见 EACCES）时都不会冲突。
 *
 * 与 check:a11y-smoke 的分工：
 *   smoke  3 条不查库路由的整页 axe（站点维度，快）
 *   themes 42 套主题夹具 × 亮暗的 color-contrast / target-size（主题维度）
 *
 * 前置：public/r/themes 需已生成（CI 由 generate-theme-registry 准备，本地见 README）。
 */
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "node_modules", "@playwright", "test", "cli.js");

/** 让操作系统分配一个当前空闲的本地端口（不假设 3001/3101 一定可用）。 */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : null;
      server.close((error) => {
        if (error) reject(error);
        else if (port) resolve(port);
        else reject(new Error("未能取得空闲端口"));
      });
    });
  });
}

const env = { ...process.env, A11Y_STRICT: "1" };
if (!env.A11Y_BASE_URL && !env.A11Y_PORT) {
  try {
    env.A11Y_PORT = String(await findFreePort());
  } catch (error) {
    console.error(
      "[check:a11y-themes] 无法分配空闲端口：",
      error instanceof Error ? error.message : String(error)
    );
    process.exit(1);
  }
}

const result = spawnSync(
  process.execPath,
  [cli, "test", "tests-a11y/themes.spec.ts"],
  {
    cwd: root,
    stdio: "inherit",
    env,
  }
);

if (result.error) {
  console.error("[check:a11y-themes] 无法启动 Playwright：", result.error.message);
}
process.exit(result.status ?? 1);
