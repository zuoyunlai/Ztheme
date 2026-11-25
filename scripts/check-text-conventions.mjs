#!/usr/bin/env node
/**
 * 中文文案规范检查（只报告，不改写）。
 *
 * 只查两条机器能可靠判定的规则：
 *   1. 中文与 ASCII 标点混排   「保存,然后」→ 应为「保存，然后」
 *   2. 省略号写成三个点        「加载中...」→ 应为「加载中…」
 *
 * 刻意不查「中文被直引号包裹」：代码里的 `"中文字符串"` 与页面上的直引号无法靠正则区分，
 * 实测 98 处全是误报（JS 字符串字面量），这条规则没有信噪比。
 *
 * 用法：node scripts/check-text-conventions.mjs [--strict]
 * 默认 exit 0（只报告）；--strict 时有命中即 exit 1。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app", "components", "lib", "utils", "hooks", "store", "config"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
const EXT = /\.(tsx?|jsx?)$/;

const PUNCT = /[\u4e00-\u9fa5][,.;:!?]|[,.;:!?][\u4e00-\u9fa5]/;
const ELLIPSIS = /[\u4e00-\u9fa5]\.\.\.|\.\.\.[\u4e00-\u9fa5]/;

function walk(dir, out) {
  let entries;
  try { entries = readdirSync(dir); } catch { return; }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    let st;
    try { st = statSync(path); } catch { continue; }
    if (st.isDirectory()) walk(path, out);
    else if (EXT.test(name)) out.push(path);
  }
}

const files = [];
for (const root of ROOTS) walk(root, files);

const findings = { punct: [], ellipsis: [] };
for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    if (/^\s*(import|export)\b/.test(line) || line.includes("className=")) return;
    const hit = { file: relative(process.cwd(), file), line: index + 1, text: line.trim().slice(0, 100) };
    if (PUNCT.test(line)) findings.punct.push(hit);
    else if (ELLIPSIS.test(line)) findings.ellipsis.push(hit);
  });
}

let total = 0;
for (const [label, list] of [["中文与 ASCII 标点混排", findings.punct], ["省略号写成 ...", findings.ellipsis]]) {
  total += list.length;
  console.log("== " + label + "：" + list.length + " 处");
  for (const f of list.slice(0, 10)) console.log("   " + f.file + ":" + f.line + "  " + f.text);
  if (list.length > 10) console.log("   … 其余 " + (list.length - 10) + " 处省略");
}
console.log("扫描 " + files.length + " 个文件，命中 " + total + " 处");
if (process.argv.includes("--strict") && total > 0) process.exit(1);
