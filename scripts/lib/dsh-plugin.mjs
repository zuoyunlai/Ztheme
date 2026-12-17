import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * 定位已安装的 DSH 主题插件目录：显式 --plugin → ~/.dsh 下各 profile 与安装目录。
 * `requiredFiles` 指定目录内必须存在的文件（转换器与体检脚本检查的文件不同）。
 *
 * @param {string | undefined} explicit
 * @param {string[]} [requiredFiles]
 * @returns {string | null}
 */
export function findDshPlugin(explicit, requiredFiles = ["themes.mjs"]) {
  if (explicit) {
    return requiredFiles.every((file) => existsSync(join(explicit, file))) ? resolve(explicit) : null;
  }

  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates = [];
  for (const base of [join(home, ".dsh", "profiles"), join(home, ".dsh")]) {
    if (!existsSync(base)) continue;
    try {
      for (const name of readdirSync(base)) {
        candidates.push(join(base, name, "node_modules", "dsh-zhuoer-theme"));
        candidates.push(join(base, name, "dsh-zhuoer-theme"));
      }
    } catch {
      /* 读不了就当没装 */
    }
  }
  candidates.push(join(home, ".dsh", "profiles", "desktop", "node_modules", "dsh-zhuoer-theme"));
  return (
    candidates.find((candidate) =>
      requiredFiles.every((file) => existsSync(join(candidate, file)))
    ) ?? null
  );
}
