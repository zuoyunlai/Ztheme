#!/usr/bin/env node
/**
 * check:error-contract —— 错误响应与错误判型的门禁。
 *
 * 两类漂移在这里被钉住：
 *
 * 1. 裸 `{ error: ... }` 响应：新路由必须走 lib/error-response 的统一结构
 *    （`{code,message,data,status}`），或显式加进 LEGACY_BARE_ERRORS 白名单。
 *    白名单按「文件 → 出现次数」精确匹配：在已豁免文件里再新增一处同样会红，
 *    清理掉存量则提示同步下调计数（只收紧，不放松）。
 * 2. 裸 `error.name === "XxxError"` 判型：业务代码必须走 lib/error-identity。
 *    那里把 instanceof 与名称字面量取并集，既兼容跨 bundle 的类身份分裂
 *    （a3bc7a35），又把名称字符串收在一处。
 *
 * 用法：npm run check:error-contract
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = ["app", "actions", "lib"];

/**
 * 存量裸响应白名单：file → 出现次数。
 *
 * 这些多是已经发布给 agent / OAuth 客户端的契约（v1、payments、r/*），
 * 改结构需要版本化与迁移期双写，先按存量冻结；只允许清理，不允许新增。
 */
const LEGACY_BARE_ERRORS = new Map([
  // OAuth 标准错误体（error / error_description）由 oauthError 生成，不能改。
  ["lib/oauth.ts", 3],
  // 已发布给 agent / OAuth / 支付回调的契约；改结构需版本化与迁移期双写。
  ["app/api/oauth/token/route.ts", 1],
  ["app/api/payments/alipay/create/route.ts", 5],
  ["app/api/subscription/route.ts", 2],
  ["app/api/theme-access/route.ts", 4],
  ["app/api/theme-access/tokens/route.ts", 4],
  ["app/api/v1/themes/route.ts", 9],
  ["app/api/v1/themes/[themeId]/route.ts", 5],
  // 公开注册表与私有索引：消费方按 { error } 分支，改结构即破坏兼容。
  ["app/r/check/route.ts", 9],
  ["app/r/private/index.json/route.ts", 1],
  ["app/r/private/themes/[id]/route.ts", 2],
  ["app/r/scenes/route.ts", 1],
  ["app/r/scenes/[id]/route.ts", 4],
  ["app/r/themes/[id]/brands/route.ts", 1],
  ["app/r/themes/[id]/card/route.ts", 1],
  ["app/r/themes/[id]/platform/route.ts", 2],
  ["app/r/themes/[id]/route.ts", 3],
  ["app/r/themes/[id]/rules/route.ts", 1],
  ["app/r/themes/[id]/tokens/route.ts", 1],
  ["app/r/themes/[id]/tokens.flat/route.ts", 1],
  // 头像与字体代理：客户端按 { error } 展示文案，暂无外部 agent 消费。
  ["app/api/account/avatar/route.ts", 8],
  ["app/api/google-fonts/route.ts", 1],
]);

/** 客户端只能拿到序列化后的错误：instanceof 永远不成立，名称是唯一线索。 */
const NAME_COMPARE_ALLOWED = new Set(["lib/query-client.tsx"]);

const BARE_ERROR_RE = /(?:NextResponse|Response)\.json\(\s*\{[\s\S]{0,160}?\berror\s*:/g;
const NAME_COMPARE_RE =
  /\.name\s*(?:===|!==)\s*["'](ThemeNotFoundError|UnauthorizedError|ValidationError|SubscriptionRequiredError|RateLimitError|RateLimitUnavailableError)["']/g;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(source) {
  // 粗粒度去注释：门禁只看代码行；注释里必然出现的 { error: ... } 示例不算违约。
  return source
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .filter((line) => !/^\s*\*/.test(line))
    .join("\n");
}

const problems = [];
const notes = [];

for (const dir of SCAN_DIRS) {
  for (const file of walk(join(ROOT, dir))) {
    const rel = relative(ROOT, file).split(sep).join("/");
    const code = stripComments(readFileSync(file, "utf8"));

    const bareCount = [...code.matchAll(BARE_ERROR_RE)].length;
    const allowedCount = LEGACY_BARE_ERRORS.get(rel) ?? 0;
    if (bareCount > allowedCount) {
      problems.push(
        `${rel}：新增 ${bareCount - allowedCount} 处裸 { error } 响应（共 ${bareCount}，白名单 ${allowedCount}）——改用 lib/error-response 的 jsonError/handleError`
      );
    } else if (bareCount < allowedCount) {
      notes.push(`${rel}：裸响应存量已降到 ${bareCount}（白名单 ${allowedCount}），请同步下调`);
    }

    const nameCount = [...code.matchAll(NAME_COMPARE_RE)].length;
    if (nameCount > 0 && !NAME_COMPARE_ALLOWED.has(rel)) {
      problems.push(
        `${rel}：${nameCount} 处裸 error.name 判型——改用 lib/error-identity（instanceof + 名称并集）`
      );
    }
  }
}

for (const note of notes) console.warn("[check:error-contract] ! " + note);

if (problems.length) {
  console.error(`[check:error-contract] ${problems.length} 处违约：`);
  for (const problem of problems) console.error("  × " + problem);
  process.exit(1);
}

console.log(
  `[check:error-contract] 通过：裸 error 响应白名单 ${LEGACY_BARE_ERRORS.size} 个文件；裸 name 判型仅 ${NAME_COMPARE_ALLOWED.size} 个豁免`
);
