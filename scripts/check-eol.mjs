#!/usr/bin/env node
/**
 * 换行符守卫：只检查「本次改动涉及的文件」，不追溯存量。
 *
 * 为什么只查改动：仓库里 477 个受管源码文件中有 199 个本来含 CR，
 * 全量扫会立刻红一片，那不是这次改动的问题。真正要防的是
 * 「一次编辑把整个文件翻成 CRLF」——它会让 commit 里出现几百行假改动，
 * 而 tsc / lint / verify 全都发现不了。
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|css|scss|yml|yaml|html)$/i;

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

let candidates = [];
try {
  const changed = git(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"]).split("\n");
  const untracked = git(["ls-files", "--others", "--exclude-standard"]).split("\n");
  candidates = [...changed, ...untracked].map((f) => f.trim()).filter(Boolean);
} catch {
  // 没有 git（或不在仓库里）就跳过，不让守卫变成阻塞
  process.exit(0);
}

const offenders = [];
for (const file of new Set(candidates)) {
  if (!TEXT_EXT.test(file)) continue;
  try {
    if (!statSync(file).isFile()) continue;
    if (readFileSync(file, "utf8").includes("\r")) offenders.push(file);
  } catch {
    // 文件已被删除等情况，忽略
  }
}

if (offenders.length > 0) {
  console.error("[check:eol] 以下改动文件含 CRLF，会让 diff 出现整篇假改动：");
  for (const f of offenders) console.error("  - " + f);
  console.error("[check:eol] 修：把文件转成 LF 后再提交（不要用编辑器另存为）。");
  process.exit(1);
}

console.log("[check:eol] 通过（改动文件均为 LF）");
