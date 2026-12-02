#!/usr/bin/env node
/**
 * 权益判定的单一真源门禁（只报告，不改写）。
 *
 * 付费墙立起来之后，最贵的 bug 不是判错，而是**判得分叉**：
 * 某个模块绕过 lib/entitlements.ts 自己查 subscription 表或自己算额度，
 * 于是「编辑器的提示」「AI 的拦截」「主题数上限」三处各说各话。
 *
 * 机器能可靠判定的四条：
 *   1. 直接查询 subscription 表的文件，必须在白名单里
 *   2. 旧的散落判定入口 getMyActiveSubscription 不得复活
 *   3. 额度上限常量不得出现在判定路径（lib/ 与 app/api/）的未登记文件里
 *   4. 免费额度计数器 user.aiRequestsUsed 的写入只允许在 lib/ai-usage-core.ts
 *
 * 第 3 条刻意只管判定路径：展示层（定价页、权益清单、toast）本来就要读这些常量，
 * 把它们也纳入会让门禁变成噪声。
 *
 * 用法：node scripts/check-entitlements.mjs [--strict]
 * 默认 exit 0（只报告）；--strict 时有命中即 exit 1。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app", "components", "lib", "utils", "hooks", "store", "config", "actions"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
const EXT = /\.(tsx?|jsx?)$/;

/** 允许直接读 subscription 表的文件。 */
const SUBSCRIPTION_READERS = new Set([
  "db/schema.ts",
  "lib/entitlements.ts",
  "actions/account.ts",
]);

/** 允许写免费额度计数器的文件。 */
const QUOTA_COUNTER_WRITERS = new Set(["lib/ai-usage-core.ts"]);

/**
 * 允许在**判定路径**（lib/ 与 app/api/）里引用额度上限常量的文件。
 *
 * 新增判定分支时必须登记，否则门禁会报「未登记的额度常量使用」——
 * 这正是要拦的：某处自己写死一个 5 或 10，额度口径就分叉了。
 */
const JUDGEMENT_QUOTA_USERS = new Set([
  "lib/constants.ts",
  "lib/entitlements.ts",
  "lib/subscription.ts",
  "lib/theme-service.ts",
  // R-06 起 generate-theme / enhance-prompt 改走 route-guard，
  // 不再自己引用额度常量，因此移出白名单——将来谁重新引入会被这里抓住。
  "lib/ai/route-guard.ts",
]);

const QUOTA_CONSTANTS = ["AI_REQUEST_FREE_TIER_LIMIT", "MAX_FREE_THEMES"];

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    let st;
    try {
      st = statSync(path);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(path, out);
    else if (EXT.test(name)) out.push(path);
  }
}

const files = [];
for (const root of ROOTS) walk(root, files);

const findings = { reader: [], legacy: [], bypass: [], counter: [] };

for (const file of files) {
  // 统一成正斜杠：Windows 下 relative() 返回的是反斜杠，白名单比对会全部落空。
  const rel = relative(process.cwd(), file).split("\\").join("/");
  const src = readFileSync(file, "utf8");

  // 1. 直接查 subscription 表
  if (/\.from\(\s*subscription(Table)?\s*\)/.test(src) && !SUBSCRIPTION_READERS.has(rel)) {
    findings.reader.push({ file: rel, line: 0, text: "直接查询 subscription 表" });
  }

  // 2. 旧的散落判定入口
  if (src.includes("getMyActiveSubscription")) {
    findings.legacy.push({ file: rel, line: 0, text: "复活了 getMyActiveSubscription" });
  }

  // 3. 判定路径里的额度常量必须登记
  const isJudgementPath = rel.startsWith("lib/") || rel.startsWith("app/api/");
  if (isJudgementPath && !JUDGEMENT_QUOTA_USERS.has(rel)) {
    const used = QUOTA_CONSTANTS.filter((name) => src.includes(name));
    if (used.length > 0) {
      findings.bypass.push({
        file: rel,
        line: 0,
        text: "判定路径里用了未登记的额度常量：" + used.join("、"),
      });
    }
  }

  // 4. 免费额度计数器被别处写
  if (/aiRequestsUsed\s*[:=]\s*(sql|executor|db\.)/.test(src) && !QUOTA_COUNTER_WRITERS.has(rel)) {
    findings.counter.push({
      file: rel,
      line: 0,
      text: "在 entitlements 之外写免费额度计数器",
    });
  }
}

let total = 0;
const RULES = [
  ["绕过单一真源直接查 subscription 表", findings.reader],
  ["复活旧的散落判定入口", findings.legacy],
  ["判定路径里用了未登记的额度常量", findings.bypass],
  ["在权益层之外写免费额度计数器", findings.counter],
];

for (const [label, list] of RULES) {
  total += list.length;
  console.log("== " + label + "：" + list.length + " 处");
  for (const f of list.slice(0, 10)) console.log("   " + f.file + "  " + f.text);
  if (list.length > 10) console.log("   … 其余 " + (list.length - 10) + " 处省略");
}
console.log("扫描 " + files.length + " 个文件，命中 " + total + " 处");
if (process.argv.includes("--strict") && total > 0) process.exit(1);
