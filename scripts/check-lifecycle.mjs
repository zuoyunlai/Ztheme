#!/usr/bin/env node
/**
 * 生命周期门禁（check:lifecycle）。
 *
 * 表可以为空（当前就是空的），但一旦写条目就必须自洽，否则旧 slug 的 200 会变成 500 或者死链：
 * - key 必须对应真实存在的 registry 文件
 * - alias 必须 kebab-case、不得与他人主键或 alias 冲突
 * - deprecated 必须给 replacedBy 或 reason
 * - replacedBy 必须存在且自身不是 deprecated（不做多级跳转）
 *
 * 用法：node scripts/check-lifecycle.mjs [--dir public/r/themes]
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const dirIdx = args.indexOf("--dir");
const THEMES_DIR = dirIdx >= 0 ? args[dirIdx + 1] : join("public", "r", "themes");
const FILE = join("data", "preset-lifecycle.json");

let table;
try {
  table = JSON.parse(readFileSync(FILE, "utf8")).presets ?? {};
} catch (e) {
  console.error("[check:lifecycle] 读不到 " + FILE + "：" + String(e?.message ?? e).slice(0, 120));
  process.exit(1);
}

const hard = [];
const slugs = new Set(
  existsSync(THEMES_DIR)
    ? readdirSync(THEMES_DIR).filter((f) => f.endsWith(".json") && f !== "registry.json").map((f) => f.replace(/\.json$/, ""))
    : []
);
const kebab = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const seenAliases = new Map();

for (const [slug, entry] of Object.entries(table)) {
  if (!slugs.has(slug)) hard.push(slug + "：登记了生命周期，但 " + join(THEMES_DIR, slug + ".json") + " 不存在");
  if (entry.status && !["active", "deprecated"].includes(entry.status)) hard.push(slug + "：status 非法 " + entry.status);
  for (const alias of entry.aliases ?? []) {
    if (!kebab.test(alias)) hard.push(slug + "：alias 不是 kebab-case（" + alias + "）");
    if (slugs.has(alias)) hard.push(slug + "：alias " + alias + " 与现有主键冲突");
    if (seenAliases.has(alias)) hard.push(slug + "：alias " + alias + " 与 " + seenAliases.get(alias) + " 重复");
    seenAliases.set(alias, slug);
  }
  if (entry.status === "deprecated") {
    if (!entry.replacedBy && !entry.reason) {
      hard.push(slug + "：deprecated 必须给 replacedBy 或 reason");
    }
    if (entry.replacedBy) {
      if (!slugs.has(entry.replacedBy)) hard.push(slug + "：replacedBy 指向不存在的 " + entry.replacedBy);
      const target = table[entry.replacedBy];
      if (target && target.status === "deprecated") hard.push(slug + "：replacedBy 指向的 " + entry.replacedBy + " 也是 deprecated（不做多级跳转）");
    }
  }
}

console.log("[check:lifecycle] 校验 " + Object.keys(table).length + " 条生命周期条目（" + slugs.size + " 套主题）");
if (hard.length) {
  console.error("[check:lifecycle] 阻断问题 " + hard.length + " 条：");
  for (const h of hard) console.error("  × " + h);
  process.exit(1);
}
console.log("[check:lifecycle] 通过（阻断 0 条）");
