#!/usr/bin/env node
/**
 * 界面文案英文残留扫描（静态，不依赖浏览器）。
 *
 * 只挑「像 UI 文案」的位置，避免全量字符串带来的误报：
 *   1. JSX 文本节点：      <h2>Customize</h2>
 *   2. 展示型 props：      label: "Themes" / title="Themes" / placeholder="Select ..."
 *
 * 判定：含 3 个以上连续英文字母、且整串不含中文、且不在 allowlist 里。
 *
 * 用法：
 *   node scripts/i18n-scan.mjs            只报告（默认 exit 0）
 *   node scripts/i18n-scan.mjs --strict   有命中即 exit 1
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const allowlist = JSON.parse(readFileSync("scripts/i18n-allowlist.json", "utf8"));
const TERMS = new Set(allowlist.terms.map((t) => t.toLowerCase()));
const PATH_IGNORE = allowlist.pathIgnore ?? [];
const LINE_SKIP = allowlist.lineSkip ?? [];

const ROOTS = ["app", "components"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
const EXT = /\.(tsx?|jsx?)$/;
const CJK = /[\u4e00-\u9fa5]/;
const HAS_WORD = /[A-Za-z]{3,}/;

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

function isEnglishCopy(raw) {
  // 模板插值 / JSX 表达式 / 代码运算符，都不是文案
  if (/\$\{|&&|\|\||=>|===|!==|[=<>]\s*\w+\s*[=<>]/.test(raw)) return false;
  const text = raw.replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ").trim();
  if (!text || text.length < 3) return false;
  // 邮箱 / URL / 文件路径不是待译文案
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return false;
  if (/^https?:\/\//.test(text)) return false;
  if (/^[A-Za-z]:[\\/]/.test(text)) return false;
  if (CJK.test(text)) return false;
  if (!HAS_WORD.test(text)) return false;
  if (/^=/.test(text)) return false; // 类型别名续行
  if (/VariantProps|^&\s/.test(text)) return false; // 类型交叉声明
  // 去掉首尾标点后如果整串就是白名单词，放过
  const normalized = text.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  if (TERMS.has(normalized.toLowerCase())) return false;
  // 纯标识符/类名风格：kebab-case、snake_case、单点路径、含冒号数量等
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(normalized)) return false;
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(normalized)) return false;
  if (/^[a-z]+\.[a-z0-9.]+$/i.test(normalized)) return false;
  if (/^\d+([.,]\d+)?\s*(px|rem|em|%|ms|s)?$/.test(normalized)) return false;
  // 全是白名单词的组合（如 "shadcn/ui themes"）放过
  const words = normalized.split(/\s+/).map((w) => w.replace(/[，,。.:：;；!?！？]$/, ""));
  if (words.every((w) => TERMS.has(w.toLowerCase()))) return false;
  return true;
}

const PROP_NAMES = new Set(["label", "title", "description", "placeholder", "aria-label", "alt"]);

const files = [];
for (const root of ROOTS) walk(root, files);

if (files.length === 0) {
  console.error("[i18n-scan] 没有扫描到任何文件：检查运行目录或 ROOTS 配置");
  process.exit(1);
}

// --all：连同 components/examples 与 components/ui 一起扫（演示样张与基础组件）
const includeAll = process.argv.includes("--all");
const FILES_IGNORE = allowlist.filesIgnore ?? [];

const findings = [];
for (const file of files) {
  const rel = relative(process.cwd(), file).replace(/\\/g, "/");
  if (FILES_IGNORE.includes(rel)) continue;
  if (!includeAll && PATH_IGNORE.some((p) => rel.includes(p))) continue;

  // 用 TS AST 精确取 JSX 文本节点：逐行正则漏跨行文案，宽松的全文件正则会误吞代码
  const text = readFileSync(file, "utf8");
  const scriptKind =
    file.endsWith(".tsx") || file.endsWith(".jsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind
  );
  const lines = text.split(/\r?\n/);
  const lineOf = (index) => sourceFile.getLineAndCharacterOfPosition(index).line;

  const report = (raw, index) => {
    if (index < 0) return;
    const lineIndex = lineOf(index);
    const line = lines[lineIndex] ?? "";
    if (LINE_SKIP.some((s) => line.includes(s))) return;
    if (/^\s*=/.test(line)) return; // 类型别名续行
    if (!isEnglishCopy(raw)) return;
    findings.push({
      file: rel,
      line: lineIndex + 1,
      text: raw.replace(/\s+/g, " ").trim().slice(0, 90),
    });
  };

  const visit = (node) => {
    if (ts.isJsxText(node)) {
      report(node.getText(sourceFile), node.getStart(sourceFile));
    } else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sourceFile);
      const init = node.initializer;
      if (
        PROP_NAMES.has(name) &&
        init &&
        (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init))
      ) {
        report(init.text, init.getStart(sourceFile));
      }
    } else if (ts.isPropertyAssignment(node)) {
      const name = node.name.getText(sourceFile).replace(/^["']|["']$/g, "");
      if (
        PROP_NAMES.has(name) &&
        (ts.isStringLiteral(node.initializer) ||
          ts.isNoSubstitutionTemplateLiteral(node.initializer))
      ) {
        report(node.initializer.text, node.initializer.getStart(sourceFile));
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
}

const byFile = new Map();
for (const f of findings) {
  if (!byFile.has(f.file)) byFile.set(f.file, []);
  byFile.get(f.file).push(f);
}

console.log("扫描文件 " + files.length + " 个（跳过 " + PATH_IGNORE.join("、") + "），命中 " + findings.length + " 处英文文案\n");
for (const [file, list] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 15)) {
  console.log(file + "  (" + list.length + ")");
  for (const item of list.slice(0, 4)) console.log("   " + item.line + ": " + item.text);
}
if (process.argv.includes("--strict") && findings.length > 0) process.exit(1);
