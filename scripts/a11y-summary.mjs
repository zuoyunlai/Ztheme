#!/usr/bin/env node
/**
 * 汇总主题维度的真机审计结果：读 reports/a11y/themes/<slug>.json，写 themes.json 并打印摘要。
 *
 * 为什么要单独一步：Playwright 按 worker 并行跑，模块级聚合在进程间不可靠；
 * 让每个主题各写一份、再合并，结果与执行顺序无关。
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { readA11yReports, summarizeThemeReport } from "./lib/a11y-reports.mjs";

const DIR = join(process.cwd(), "reports", "a11y", "themes");
const OUT = join(process.cwd(), "reports", "a11y", "themes.json");

if (!existsSync(DIR)) {
  console.error("[a11y:summary] 还没有结果：先跑 npm run a11y:themes");
  process.exit(1);
}

const reports = readA11yReports(DIR);
const byRule = new Map();
const byTheme = [];
let nodesTotal = 0;

for (const { slug, data: report } of reports) {
  const { nodes: count } = summarizeThemeReport(report);
  for (const mode of ["light", "dark"]) {
    for (const violation of report[mode] ?? []) {
      const bucket = byRule.get(violation.id) ?? { id: violation.id, impact: violation.impact, help: violation.help, nodes: 0, themes: new Set() };
      bucket.nodes += violation.nodes.length;
      bucket.themes.add(slug);
      byRule.set(violation.id, bucket);
    }
  }
  nodesTotal += count;
  if (count) byTheme.push({ slug, nodes: count });
}

mkdirSync(join(process.cwd(), "reports", "a11y"), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      themes: reports.length,
      nodes: nodesTotal,
      rules: [...byRule.values()].map((b) => ({ ...b, themes: [...b.themes].sort() })),
      byTheme: byTheme.sort((a, b) => b.nodes - a.nodes),
    },
    null,
    2
  ),
  "utf8"
);

console.log(`[a11y:summary] ${reports.length} 套主题，${nodesTotal} 个违规节点`);
for (const bucket of [...byRule.values()].sort((a, b) => b.nodes - a.nodes)) {
  console.log(`  ${bucket.id}（${bucket.impact ?? "n/a"}）：${bucket.nodes} 节点 / ${bucket.themes.size} 套`);
}
console.log(`[a11y:summary] 明细写进 ${OUT}`);
