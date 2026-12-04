#!/usr/bin/env node
/**
 * 汇总主题维度的真机审计结果：读 reports/a11y/themes/<slug>.json，写 themes.json 并打印摘要。
 *
 * 为什么要单独一步：Playwright 按 worker 并行跑，模块级聚合在进程间不可靠；
 * 让每个主题各写一份、再合并，结果与执行顺序无关。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), "reports", "a11y", "themes");
const OUT = join(process.cwd(), "reports", "a11y", "themes.json");

let files = [];
try {
  files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
} catch {
  console.error("[a11y:summary] 还没有结果：先跑 npm run a11y:themes");
  process.exit(1);
}

const byRule = new Map();
const byTheme = [];
let nodesTotal = 0;

for (const file of files.sort()) {
  const slug = file.replace(/\.json$/, "");
  const report = JSON.parse(readFileSync(join(DIR, file), "utf8"));
  let count = 0;
  for (const mode of ["light", "dark"]) {
    for (const violation of report[mode] ?? []) {
      const bucket = byRule.get(violation.id) ?? { id: violation.id, impact: violation.impact, help: violation.help, nodes: 0, themes: new Set() };
      bucket.nodes += violation.nodes.length;
      bucket.themes.add(slug);
      byRule.set(violation.id, bucket);
      count += violation.nodes.length;
      nodesTotal += violation.nodes.length;
    }
  }
  if (count) byTheme.push({ slug, nodes: count });
}

mkdirSync(join(process.cwd(), "reports", "a11y"), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      themes: files.length,
      nodes: nodesTotal,
      rules: [...byRule.values()].map((b) => ({ ...b, themes: [...b.themes].sort() })),
      byTheme: byTheme.sort((a, b) => b.nodes - a.nodes),
    },
    null,
    2
  ),
  "utf8"
);

console.log(`[a11y:summary] ${files.length} 套主题，${nodesTotal} 个违规节点`);
for (const bucket of [...byRule.values()].sort((a, b) => b.nodes - a.nodes)) {
  console.log(`  ${bucket.id}（${bucket.impact ?? "n/a"}）：${bucket.nodes} 节点 / ${bucket.themes.size} 套`);
}
console.log(`[a11y:summary] 明细写进 ${OUT}`);
