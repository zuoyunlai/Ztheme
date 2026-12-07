#!/usr/bin/env node
/**
 * check:a11y-themes —— 42 套内置主题 × 亮暗的对比度/点击目标矩阵，严格模式跑。
 *
 * 为什么单独一个脚本而不是在 package.json 里写 `A11Y_STRICT=1 playwright …`：
 * npm scripts 在 Windows 上默认由 cmd.exe 执行，`VAR=1 cmd` 的写法不生效；
 * 这里用 Node 设环境变量再拉起 Playwright，本地与 CI 同一条命令。
 *
 * 与 check:a11y-smoke 的分工：
 *   smoke  3 条不查库路由的整页 axe（站点维度，快）
 *   themes 42 套主题夹具 × 亮暗的 color-contrast / target-size（主题维度）
 *
 * 前置：public/r/themes 需已生成（CI 由 generate-theme-registry 准备，本地见 README）。
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "node_modules", "@playwright", "test", "cli.js");

const result = spawnSync(
  process.execPath,
  [cli, "test", "tests-a11y/themes.spec.ts"],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, A11Y_STRICT: "1" },
  }
);

if (result.error) {
  console.error("[check:a11y-themes] 无法启动 Playwright：", result.error.message);
}
process.exit(result.status ?? 1);
