import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** 门禁脚本默认跳过的目录。 */
export const DEFAULT_SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);

/**
 * 递归列出目录下的文件，供各门禁脚本共用。
 *
 * @param {string} dir
 * @param {{
 *   skipDir?: (name: string) => boolean,
 *   filter?: (name: string, fullPath: string) => boolean,
 *   out?: string[],
 * }} [options]
 * @returns {string[]}
 */
export function walkFiles(dir, options = {}) {
  const {
    skipDir = (name) => DEFAULT_SKIP_DIRS.has(name),
    filter = () => true,
    out = [],
  } = options;

  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }

  for (const name of entries) {
    if (skipDir(name)) continue;
    const full = join(dir, name);
    let stat;
    try {
      stat = statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      walkFiles(full, { ...options, out });
    } else if (filter(name, full)) {
      out.push(full);
    }
  }
  return out;
}
