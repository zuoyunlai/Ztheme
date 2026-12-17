import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * 读取某个 a11y 报告目录下的全部 JSON（按文件名排序，聚合结果与执行顺序无关）。
 *
 * @param {string} dir
 * @returns {Array<{ file: string, slug: string, mtime: number, data: any }>}
 */
export function readA11yReports(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => ({
      file,
      slug: file.replace(/\.json$/, ""),
      mtime: statSync(join(dir, file)).mtimeMs,
      data: JSON.parse(readFileSync(join(dir, file), "utf8")),
    }));
}

/** 单份报告里 violations 数组的节点总数。 */
export function violationNodes(violations) {
  return (violations ?? []).reduce((sum, violation) => sum + (violation.nodes?.length ?? 0), 0);
}

/** 主题维度报告按 light/dark 汇总节点数与规则 id。 */
export function summarizeThemeReport(report) {
  const modes = {};
  let nodes = 0;
  for (const mode of ["light", "dark"]) {
    const violations = report[mode] ?? [];
    const count = violationNodes(violations);
    modes[mode] = { nodes: count, rules: violations.map((violation) => violation.id) };
    nodes += count;
  }
  return { nodes, modes };
}
