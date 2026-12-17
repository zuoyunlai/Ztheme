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

import { createArgv } from "./lib/argv.mjs";

const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|css|scss|yml|yaml|html)$/i;

const { has, valueOf } = createArgv();
const base = valueOf("--base") ?? process.env.CHECK_EOL_BASE;
if (has("--base") && !base) {
  console.error("[check:eol] --base 需要提供 git ref，例如 --base origin/main");
  process.exit(2);
}

function git(args) {
  // core.quotepath=false：中文文件名不再被转义成 "\344\270\255..."，否则 stat 不到
  return execFileSync("git", ["-c", "core.quotepath=false", ...args], {
    encoding: "utf8",
  }).trim();
}

let candidates = [];
try {
  // CI 是干净检出：必须看「本次提交范围」，只看工作区永远为空
  if (base) {
    candidates.push(
      ...git(["diff", "--name-only", "--diff-filter=ACMR", `${base}...HEAD`]).split("\n")
    );
  }
  // 本地/CI 都带上未提交改动与未跟踪文件
  candidates.push(...git(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"]).split("\n"));
  candidates.push(...git(["ls-files", "--others", "--exclude-standard"]).split("\n"));
} catch (error) {
  const message = String(error?.stderr ?? error?.message ?? error);
  if (/not a git repository/i.test(message)) {
    // 没有 git（或不在仓库里）就跳过，不让守卫变成阻塞
    process.exit(0);
  }
  console.error("[check:eol] 读取 git 改动失败：" + message.trim());
  process.exit(2);
}

candidates = candidates.map((file) => file.trim()).filter(Boolean);

const offenders = [];
for (const file of new Set(candidates)) {
  if (!TEXT_EXT.test(file)) continue;
  try {
    if (!statSync(file).isFile()) continue;
    if (readFileSync(file, "utf8").includes("\r")) offenders.push(file);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.warn("[check:eol] 无法读取 " + file + "：" + error.message);
    }
  }
}

if (offenders.length > 0) {
  console.error("[check:eol] 以下改动文件含 CRLF，会让 diff 出现整篇假改动：");
  for (const f of offenders) console.error("  - " + f);
  console.error("[check:eol] 修：把文件转成 LF 后再提交（不要用编辑器另存为）。");
  process.exit(1);
}

console.log("[check:eol] 通过（改动文件均为 LF）");
