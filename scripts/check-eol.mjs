#!/usr/bin/env node
/**
 * 换行符守卫。
 *
 * 默认只检查「本次改动涉及的文件」，不追溯存量：真正要防的是
 * 「一次编辑把整个文件翻成 CRLF」——它会让 commit 里出现几百行假改动，
 * 而 tsc / lint / verify 全都发现不了。
 *
 * `--all` 是完整的全量入口：扫描 git 跟踪的全部文本文件。历史上确实有
 * 一批 CRLF 存量，但 .gitattributes（* text=auto eol=lf）统一之后工作区
 * 已经是干净的，所以 verify / CI 直接跑 `--all`，不再依赖「恰好改到哪个
 * 文件」这种降级策略。需要只看改动时仍可传 `--base <ref>`。
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|mdx|css|scss|yml|yaml|html)$/i;

const all = process.argv.includes("--all");
const baseFlag = process.argv.indexOf("--base");
const base = baseFlag >= 0 ? process.argv[baseFlag + 1] : process.env.CHECK_EOL_BASE;
if (baseFlag >= 0 && !base) {
  console.error("[check:eol] --base 需要提供 git ref，例如 --base origin/main");
  process.exit(2);
}
if (all && base) {
  console.error("[check:eol] --all 与 --base 不能同时使用：--all 已经覆盖全部受管文件");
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
  if (all) {
    // 全量：受管文件一律检查，不依赖本次 diff
    candidates.push(...git(["ls-files"]).split("\n"));
  } else {
    // CI 是干净检出：必须看「本次提交范围」，只看工作区永远为空
    if (base) {
      candidates.push(
        ...git(["diff", "--name-only", "--diff-filter=ACMR", `${base}...HEAD`]).split("\n")
      );
    }
    // 本地/CI 都带上未提交改动与未跟踪文件
    candidates.push(...git(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"]).split("\n"));
    candidates.push(...git(["ls-files", "--others", "--exclude-standard"]).split("\n"));
  }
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

console.log(
  all
    ? `[check:eol] 通过（${new Set(candidates).size} 个受管文件均为 LF）`
    : "[check:eol] 通过（改动文件均为 LF）"
);
