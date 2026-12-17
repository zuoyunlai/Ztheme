#!/usr/bin/env node --import tsx
/**
 * 生命周期门禁（check:lifecycle）。
 *
 * 表可以为空（当前就是空的），但一旦写条目就必须自洽，否则旧 slug 的 200 会变成 500 或者死链：
 * - key 必须对应真实存在的 registry 文件
 * - alias 必须 kebab-case、不得与他人主键或 alias 冲突
 * - deprecated 必须给 replacedBy 或 reason
 * - replacedBy 必须存在且自身不是 deprecated（不做多级跳转）
 *
 * 校验规则在 utils/preset-lifecycle.ts（与运行时/单测共用），这里只负责读文件与输出。
 *
 * 用法：node --import tsx scripts/check-lifecycle.ts [--dir public/r/themes]
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { validatePresetLifecycle, type PresetLifecycle } from "../utils/preset-lifecycle";
import { createArgv } from "./lib/argv.mjs";

const { valueOf } = createArgv();
const THEMES_DIR = valueOf("--dir") ?? join("public", "r", "themes");
const FILE = join("data", "preset-lifecycle.json");

let table: Record<string, PresetLifecycle>;
try {
  table =
    (JSON.parse(readFileSync(FILE, "utf8")) as { presets?: Record<string, PresetLifecycle> })
      .presets ?? {};
} catch (e) {
  console.error(
    "[check:lifecycle] 读不到 " + FILE + "：" + String((e as Error)?.message ?? e).slice(0, 120)
  );
  process.exit(1);
}

const slugs = new Set(
  existsSync(THEMES_DIR)
    ? readdirSync(THEMES_DIR)
        .filter((file) => file.endsWith(".json") && file !== "registry.json")
        .map((file) => file.replace(/\.json$/, ""))
    : []
);

const hard = validatePresetLifecycle(table, slugs, {
  themeFile: (slug) => join(THEMES_DIR, slug + ".json"),
});

console.log(
  "[check:lifecycle] 校验 " + Object.keys(table).length + " 条生命周期条目（" + slugs.size + " 套主题）"
);
if (hard.length) {
  console.error("[check:lifecycle] 阻断问题 " + hard.length + " 条：");
  for (const issue of hard) console.error("  × " + issue);
  process.exit(1);
}
console.log("[check:lifecycle] 通过（阻断 0 条）");
