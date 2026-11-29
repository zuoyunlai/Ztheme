#!/usr/bin/env node --import tsx
/**
 * 场景契约门禁：静态检查 `components/examples/*` 是否仍满足 `data/scenes.json` 的声明。
 *
 * 边界：只读源码文本，不启动浏览器，不证明渲染结果；对外统一叫「契约自检」。
 *
 * 用法：
 *   npm run check:scenes          # 人类可读报告
 *   npm run check:scenes -- --json
 *   npm run check:scenes -- --strict   # 提醒（warn）也判失败
 *
 * 退出码：0 无 error（--strict 时也无 warn）；1 有 error 或 strict 下的 warn；2 配置或文件系统错误。
 */
import { checkScenes, type ScenesReport } from "../utils/scenes";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const strict = args.includes("--strict");

let report: ScenesReport;
try {
  report = checkScenes();
} catch (error) {
  console.error(`[check:scenes] ${(error as Error).message}`);
  process.exit(2);
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const scene of report.scenes) {
    if (scene.errors.length === 0 && scene.warnings.length === 0) continue;
    const tail = scene.warnings.length > 0 ? `，${scene.warnings.length} 个提醒` : "";
    console.log(`场景 ${scene.id}：${scene.errors.length} 个错误${tail}`);
    for (const message of scene.errors) console.log(`  × ${message}`);
    for (const message of scene.warnings) console.log(`  ! ${message}`);
  }
  const { total, passed, failed, errors, warnings } = report.summary;
  console.log(`${total} 个场景，${passed} 通过，${failed} 失败（${errors} error / ${warnings} warn）`);
}

process.exit(
  report.summary.errors > 0 || (strict && report.summary.warnings > 0) ? 1 : 0
);
