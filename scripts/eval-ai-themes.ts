#!/usr/bin/env node
/**
 * 离线评测：脚本 A（切片 D）。
 *
 * 用法：
 *   node --import tsx scripts/eval-ai-themes.ts            # 判定（指纹不符即失败）
 *   node --import tsx scripts/eval-ai-themes.ts --approve  # 批准当前结果（写 baseline）
 *   node --import tsx scripts/eval-ai-themes.ts --verbose   # 打印每条检查
 *
 * 为什么要有 baseline 与指纹：没有指纹时，改了提示词再跑一遍全绿，等于什么都没证明。
 * 指纹不符 → 必须先重置基线，而重置这个动作是显式的（--approve），会写进提交历史。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { fingerprint, gradeTheme, loadCases, type Styles } from "./lib/ai-eval";

const CASES = join("data", "ai-eval-cases.json");
const FIXTURES = join("tests", "fixtures", "ai-themes");
const BASELINE = join("data", "ai-eval-baseline.json");

const args = process.argv.slice(2);
const approve = args.includes("--approve");
const verbose = args.includes("--verbose");

const cases = loadCases(CASES);
// 只认 cases 点名的样本：目录里多出一个未被引用的 .json 不该改变指纹，
// 否则同一份提交在不同机器上（目录里有本地草稿）会算出两个值。
const fixtures = [...new Set(cases.map((c) => c.id + ".json"))].sort();
const sourceFiles = [
  "lib/ai/prompts.ts",
  "lib/ai/shortlist.ts",
  // 工具描述与输入 schema 也会改变生成行为，一起绑进指纹
  "lib/ai/generate-theme/tools.ts",
  "scripts/lib/ai-eval.ts",
  CASES,
  ...fixtures.map((f) => join(FIXTURES, f)),
];
const print = fingerprint(sourceFiles);

let failed = 0;
const summary: { id: string; ok: boolean; failed: string[] }[] = [];
for (const c of cases) {
  const file = join(FIXTURES, c.id + ".json");
  let styles: Styles;
  try {
    styles = JSON.parse(readFileSync(file, "utf8")) as Styles;
  } catch (e) {
    console.error("[check:ai-eval] 读不到样本 " + file + "：" + String((e as Error).message).slice(0, 120));
    failed += 1;
    continue;
  }
  const checks = gradeTheme(styles, c.expect);
  const bad = checks.filter((x) => !x.ok);
  if (bad.length) failed += 1;
  summary.push({ id: c.id, ok: bad.length === 0, failed: bad.map((x) => x.name) });
  if (bad.length || verbose) {
    console.log((bad.length ? "× " : "√ ") + c.id);
    for (const x of bad.length ? bad : checks) console.log("    " + (x.ok ? "·" : "×") + " " + x.name + "：" + x.detail);
  }
}

// known-bad：真实翻车样本必须仍然红。清单为空则什么都不检查（当前就是空的）。
const KNOWN_BAD = join("tests", "fixtures", "ai-themes", "known-bad");
if (existsSync(join(KNOWN_BAD, "index.json"))) {
  const manifest = JSON.parse(readFileSync(join(KNOWN_BAD, "index.json"), "utf8")) as {
    cases?: { file: string; case: string; expectFail?: string[] }[];
  };
  for (const entry of manifest.cases ?? []) {
    const path = join(KNOWN_BAD, entry.file);
    const target = cases.find((x) => x.id === entry.case);
    if (!target || !existsSync(path)) {
      console.error("[check:ai-eval] known-bad 条目无效：" + entry.file);
      failed += 1;
      continue;
    }
    const failing = gradeTheme(JSON.parse(readFileSync(path, "utf8")) as Styles, target.expect)
      .filter((x) => !x.ok)
      .map((x) => x.name);
    if (!failing.length) {
      console.error("[check:ai-eval] known-bad 样本不再红：" + entry.file + "（用例可能被校准过头）");
      failed += 1;
    }
  }
}

let baseline: { approvedAt?: string; fingerprint?: string; cases?: unknown[] } | null = null;
try {
  // 剥 BOM：Windows 编辑器/Set-Content 写出的 UTF-8 带 BOM 会让 JSON.parse 失败，
  // 于是门禁退化成「没有基线」——照样 fail-closed，但报错信息会指着错的地方。
  baseline = JSON.parse(readFileSync(BASELINE, "utf8").replace(/^\uFEFF/, ""));
} catch {
  baseline = null;
}

console.log("[check:ai-eval] 用例 " + cases.length + " 条，失败 " + failed + " 条，指纹 " + print.slice(0, 12));

/**
 * 指纹漂移即判定失败。
 *
 * 文件头写明「指纹不符即失败」，但实现长期只 console.warn，
 * 结果 2026-11-29 两次改了提示词/工具定义的提交都没被拦住，
 * 直到一周后的 verify 才冒出一条没人看的提示。这里恢复文档契约。
 */
let fingerprintDrifted = false;

if (approve) {
  // 指纹按 git 里的内容算（和 CI 检出的是同一份）。只要被覆盖的文件还有未提交改动，
  // 批准写下的就是「上一份」的指纹，而 CI 会按新内容算——两边永远对不上。
  // 这里直接拒绝：先提交，再批准。
  try {
    const dirty = execFileSync("git", ["status", "--porcelain", "--", ...sourceFiles], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (dirty) {
      console.error(
        "[check:ai-eval] 拒绝批准：以下文件有未提交改动。\n" +
          "指纹按已提交内容计算，请先提交这些改动，再跑 --approve。\n" +
          dirty
      );
      process.exit(1);
    }
  } catch {
    // 不是 git 仓库（或没有 git）就跳过这层检查
  }
  writeFileSync(
    BASELINE,
    JSON.stringify({ approvedAt: new Date().toISOString().slice(0, 10), fingerprint: print, cases: summary }, null, 2) + "\n"
  );
  console.log("[check:ai-eval] 已写基线 " + BASELINE);
} else if (!baseline) {
  console.error("[check:ai-eval] 没有基线。先跑 --approve 批准一次当前结果。");
  process.exit(1);
} else if (baseline.fingerprint !== print) {
  // 早先这里只 warn，理由是「换行/编辑器回写/git 实现差异会让指纹跨机器不稳」。
  // 那个理由已经过时：fingerprint 走 blobHashes()，对已跟踪文件用的是
  // `git ls-tree HEAD` 的 blob 哈希——内容寻址，同一份提交在任何机器上都相同；
  // 未跟踪文件走内容哈希且已做 CRLF 归一。所以指纹现在是**确定**的，可以当红灯。
  //
  // 注意判定用的是 HEAD 的内容，不是工作区：本地改了提示词还没提交时这里不会红，
  // 红点在「改了并提交、却没重新批准」的那一刻——正是 11-29 漏掉的那一步。
  console.error(
    "[check:ai-eval] 失败：评测输入的指纹与上次批准不同（提示词/评测器/用例/样本有改动）。\n" +
      "  基线 " + String(baseline.fingerprint).slice(0, 12) + " ≠ 当前 " + print.slice(0, 12) + "\n" +
      "  改了评测输入就必须重新批准——这是 data/catalog-summary.json 里的\n" +
      "  promotionPolicy.promptChangeRequiresEvalReapproval，此前只是声明、没有机器执行。\n" +
      "  处理：确认下面的用例全过后执行 npm run check:ai-eval -- --approve，\n" +
      "  并把 data/ai-eval-baseline.json 放进**同一个提交**（否则 CI 检出旧基线会继续红）。"
  );
  fingerprintDrifted = true;
}

if (failed || fingerprintDrifted) process.exit(1);
console.log("[check:ai-eval] 通过");
