#!/usr/bin/env node
/**
 * 把真机审计结果合并成可入库的基线：reports/a11y/** → data/a11y-baseline.json。
 *
 * 为什么要落一份进仓库：reports/ 是可重跑的产物（gitignore），但审计页、/rules 与 CLI
 * 需要知道「这套主题到底跑没跑过、跑出来几条」。基线只记计数与规则 id，不存整页 HTML。
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const THEME_DIR = join(ROOT, "reports", "a11y", "themes");
const APP_DIR = join(ROOT, "reports", "a11y", "app");
const OUT = join(ROOT, "data", "a11y-baseline.json");

const readAll = (dir) => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ file: f, data: JSON.parse(readFileSync(join(dir, f), "utf8")) }));
};

const themes = {};
let themeNodes = 0;
for (const { file, data } of readAll(THEME_DIR)) {
  const slug = file.replace(/\.json$/, "");
  const modes = {};
  let nodes = 0;
  for (const mode of ["light", "dark"]) {
    const violations = data[mode] ?? [];
    const count = violations.reduce((sum, v) => sum + v.nodes.length, 0);
    modes[mode] = { nodes: count, rules: violations.map((v) => v.id) };
    nodes += count;
  }
  themes[slug] = { nodes, ...modes };
  themeNodes += nodes;
}

const routes = {};
let routeNodes = 0;
for (const { file, data } of readAll(APP_DIR)) {
  const path = data.path ?? "/" + file.replace(/\.json$/, "");
  const count = (data.violations ?? []).reduce((sum, v) => sum + v.nodes.length, 0);
  routes[path] = {
    status: data.status ?? 0,
    skipped: data.skipped ?? null,
    nodes: count,
    rules: (data.violations ?? []).map((v) => v.id),
  };
  routeNodes += count;
}

const baseline = {
  $comment:
    "真机无障碍审计基线。由 npm run a11y:baseline 从 reports/a11y 合并；只记计数与规则 id。" +
    "主题维度跑 42 套 × 亮暗（color-contrast / target-size），站点维度跑 8 条核心路由（全量 axe）。",
  generatedAt: new Date().toISOString(),
  themes,
  routes,
  totals: { themeNodes, routeNodes, themes: Object.keys(themes).length, routes: Object.keys(routes).length },
};

writeFileSync(OUT, JSON.stringify(baseline, null, 2) + "\n", "utf8");
console.log(
  `[a11y:baseline] ${baseline.totals.themes} 套主题 / ${themeNodes} 节点；${baseline.totals.routes} 条路由 / ${routeNodes} 节点 → ${OUT}`
);
