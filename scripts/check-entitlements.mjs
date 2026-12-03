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
  // 退款回收权益：这是**写路径**（把被退订单的订阅截断、把后续顺延行前移），
  // 不是权益判定。判定仍然只走 lib/entitlements.ts。
  "lib/refund-service.ts",
]);

/** 允许写免费额度计数器的文件。 */
const QUOTA_COUNTER_WRITERS = new Set(["lib/ai-usage-core.ts"]);

/**
 * 允许引用分档额度表 ai_feature_quota 的文件。
 *
 * 分档额度改造之后，这一列就是额度真源；谁在权益层之外改它，
 * 额度口径就会分叉（旧门禁盯的是已经删除的 user.ai_requests_used）。
 */
const FEATURE_QUOTA_FILES = new Set([
  "db/schema.ts",
  "lib/entitlements.ts",
  "lib/ai-usage-core.ts",
]);

/**
 * 允许在**判定路径**（lib/ 与 app/api/）里引用额度上限常量的文件。
 *
 * 新增判定分支时必须登记，否则门禁会报「未登记的额度常量使用」——
 * 这正是要拦的：某处自己写死一个 5 或 10，额度口径就分叉了。
 *
 * 白名单里必须有 **AI_GENERATE_FREE_LIMIT / AI_HELPER_FREE_LIMIT / AI_FEATURE_QUOTA**：
 * 分档额度改造之后，新常量才是判定路径真正读的那几个；
 * 只登记旧的 AI_REQUEST_FREE_TIER_LIMIT 会让新口径处于门禁盲区。
 */
const JUDGEMENT_QUOTA_USERS = new Set([
  "lib/constants.ts",
  "lib/entitlements.ts",
  "lib/subscription.ts",
  "lib/theme-service.ts",
  // 额度真源：按功能分档的配额表在这里
  "lib/ai/features.ts",
  // 扣减与退款读同一张 ai_feature_quota 表
  "lib/ai-usage-core.ts",
]);

const QUOTA_CONSTANTS = [
  "AI_REQUEST_FREE_TIER_LIMIT",
  "AI_GENERATE_FREE_LIMIT",
  "AI_HELPER_FREE_LIMIT",
  "AI_FEATURE_QUOTA",
  "MAX_FREE_THEMES",
];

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

/**
 * 提取「代码部分」：去掉注释与字符串字面量。
 *
 * 为什么需要：下面两条规则本来是拿整个源文件做文本匹配，于是
 * **注释里提到常量名也会被判红**——本轮就踩过一次：
 * 一段解释「免费额度只有几次」的注释里写了额度常量的全名，
 * 门禁立刻报「判定路径里用了未登记的额度常量」。
 *
 * 判定要看的从来不是文档，而是**真的用了这个标识符**。
 * 去掉注释与字符串之后，剩下的才是可执行的代码。
 *
 * 顺序有讲究：先去掉字符串，再去注释——否则字符串里的 "//" 会被
 * 当成行注释起点，把后面整行吃掉。
 */
function codeOnly(src) {
  return (
    src
      // 字符串字面量（单引号 / 双引号 / 模板字符串）
      .replace(/`(?:[^`\\]|\\.)*`/g, '""')
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      // 块注释
      .replace(/\/\*[\s\S]*?\*\//g, "")
      // 行注释
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1")
  );
}

const findings = { reader: [], legacy: [], bypass: [], counter: [] };

for (const file of files) {
  // 统一成正斜杠：Windows 下 relative() 返回的是反斜杠，白名单比对会全部落空。
  const rel = relative(process.cwd(), file).split("\\").join("/");
  const src = readFileSync(file, "utf8");
  // 判定只看代码，不看注释与文案
  const code = codeOnly(src);

  // 1. 直接查 subscription 表
  if (/\.from\(\s*subscription(Table)?\s*\)/.test(code) && !SUBSCRIPTION_READERS.has(rel)) {
    findings.reader.push({ file: rel, line: 0, text: "直接查询 subscription 表" });
  }

  // 2. 旧的散落判定入口
  if (code.includes("getMyActiveSubscription")) {
    findings.legacy.push({ file: rel, line: 0, text: "复活了 getMyActiveSubscription" });
  }

  // 3. 判定路径里的额度常量必须登记
  const isJudgementPath = rel.startsWith("lib/") || rel.startsWith("app/api/");
  if (isJudgementPath && !JUDGEMENT_QUOTA_USERS.has(rel)) {
    const used = QUOTA_CONSTANTS.filter((name) => code.includes(name));
    if (used.length > 0) {
      findings.bypass.push({
        file: rel,
        line: 0,
        text: "判定路径里用了未登记的额度常量：" + used.join("、"),
      });
    }
  }

  // 4. 免费额度计数器被别处写
  if (/aiRequestsUsed\s*[:=]\s*(sql|executor|db\.)/.test(code) && !QUOTA_COUNTER_WRITERS.has(rel)) {
    findings.counter.push({
      file: rel,
        line: 0,
      text: "在 entitlements 之外写免费额度计数器",
    });
  }

  // 5. 分档额度表 ai_feature_quota 只能在登记文件里被碰
  if (code.includes("aiFeatureQuota") && !FEATURE_QUOTA_FILES.has(rel)) {
    findings.counter.push({
      file: rel,
      line: 0,
      text: "在权益层之外读写分档额度表 ai_feature_quota",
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
