#!/usr/bin/env node
/**
 * AI 端点统一入口门禁（只报告，不改写）。
 *
 * R-06 引入的守门人。背景：
 *
 * 改动前 `lib/ai/route-guard.ts` 的注释写着「所有新 AI 端点都应经过这里，
 * 避免出现『不计额度、不限流』的旁路」——但那只是**建议**。
 * 实际有两条最贵的链路（generate-theme / enhance-prompt）自己实现了一遍
 * 身份解析、限流与扣费，于是：
 *   - CLI / agent 用 PAT 调不到这两个端点（能力矩阵断口）
 *   - 它们的限流键建立在可伪造的 IP 上
 *   - 它们的扣费不走统一入口，将来改额度口径必然漏改
 *
 * 这个门禁把那三行注释变成**强制**。它能可靠判定四件事：
 *   1. 凡是在 route.ts 里调模型的，都必须 import route-guard 的入口
 *   2. AI 端点不得直接 import getCurrentUserId（身份解析旁路）
 *   3. AI 端点不得直接调 tryConsumeFreeQuota / recordAIUsageForUser（扣费旁路）
 *   4. AI 端点不得自己 import 额度上限常量（额度口径分叉）
 *
 * 用法：node scripts/check-ai-endpoints.mjs [--strict]
 * 默认 exit 0（只报告）；--strict 时有命中即 exit 1。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app/api"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git"]);
const EXT = /\.tsx?$/;

/** 判定「这个文件调了模型」的信号。 */
const MODEL_CALLS = [
  "generateObject",
  "generateText",
  "streamText",
  "streamObject",
  "generateImage",
];

/** 统一入口必须提供的函数。 */
const GUARD_FUNCTIONS = ["startAiRequest", "chargeAiRequest"];

/** AI 端点不得直接使用的旁路。 */
const BYPASS_IMPORTS = ["getCurrentUserId"];
/**
 * 扣费旁路。
 *
 * tryConsumeFeatureQuota 是分档额度改造之后的扣费入口——
 * 端点必须走 chargeAiRequest，自己调它就绕过了「按功能分档 + 失败退还」。
 */
const BYPASS_CALLS = ["tryConsumeFreeQuota", "recordAIUsageForUser", "tryConsumeFeatureQuota"];

/** AI 端点不得自己引用额度上限常量。 */
const QUOTA_CONSTANTS = [
  "AI_REQUEST_FREE_TIER_LIMIT",
  "AI_GENERATE_FREE_LIMIT",
  "AI_HELPER_FREE_LIMIT",
  "AI_FEATURE_QUOTA",
];

/**
 * 允许不走统一入口的例外。
 *
 * 目前为空——将来若有端点确实不适合（例如纯代理、不扣额度的转译接口），
 * 必须在这里登记并写清理由，否则门禁会把它挡住。
 */
const EXEMPT = new Set();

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

const findings = [];

for (const file of files) {
  const rel = relative(process.cwd(), file).split("\\").join("/");
  if (EXEMPT.has(rel)) continue;

  const src = readFileSync(file, "utf8");

  const callsModel = MODEL_CALLS.some((fn) => new RegExp(`\\b${fn}\\s*\\(`).test(src));
  if (!callsModel) continue;

  const usesGuard = GUARD_FUNCTIONS.some((fn) =>
    new RegExp(`\\b${fn}\\s*\\(`).test(src)
  );
  if (!usesGuard) {
    findings.push({
      file: rel,
      rule: "AI 端点必须经过 lib/ai/route-guard.ts",
      text: `调了模型但没有调用 ${GUARD_FUNCTIONS.join(" / ")}`,
    });
  }

  for (const fn of BYPASS_IMPORTS) {
    if (new RegExp(`import[^;]*\\b${fn}\\b[^;]*from`).test(src)) {
      findings.push({
        file: rel,
        rule: "AI 端点不得自行解析身份",
        text: `直接 import ${fn}：身份解析必须由 route-guard 的 resolveAiUserId 统一做`,
      });
    }
  }

  for (const fn of BYPASS_CALLS) {
    if (new RegExp(`\\b${fn}\\s*\\(`).test(src)) {
      findings.push({
        file: rel,
        rule: "AI 端点不得自行扣额度",
        text: `直接调用 ${fn}：扣费必须走 route-guard 的 chargeAiRequest`,
      });
    }
  }

  // chargeAiRequest 的第 4 个参数是 feature。不传就无法按功能分档额度，
  // 所有功能会退回共用一份额度——那正是这次改造要消除的东西。
  const chargeCalls = [...src.matchAll(/chargeAiRequest\s*\(([^;]*?)\)/gs)];
  for (const call of chargeCalls) {
    const args = call[1];
    // 按顶层逗号切分（忽略括号内的逗号）
    let depth = 0;
    let count = 1;
    for (const ch of args) {
      if (ch === "(" || ch === "[" || ch === "{") depth += 1;
      else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
      else if (ch === "," && depth === 0) count += 1;
    }
    if (count < 4) {
      findings.push({
        file: rel,
        rule: "chargeAiRequest 必须声明 feature",
        text: `只传了 ${count} 个参数——第 4 个参数是 AiFeature，不传就无法按功能分档额度`,
      });
    }
  }

  for (const name of QUOTA_CONSTANTS) {
    if (src.includes(name)) {
      findings.push({
        file: rel,
        rule: "AI 端点不得自行引用额度上限常量",
        text: `引用了 ${name}：额度口径只在 lib/ai/route-guard.ts 一处`,
      });
    }
  }
}

const total = findings.length;

if (total === 0) {
  console.log("[check-ai-endpoints] OK：所有 AI 端点都经过统一入口");
} else {
  console.error(`[check-ai-endpoints] 发现 ${total} 处 AI 端点旁路：`);
  for (const f of findings) {
    console.error(`  ${f.file}`);
    console.error(`    · ${f.rule}：${f.text}`);
  }
}

if (process.argv.includes("--strict") && total > 0) {
  process.exit(1);
}
process.exit(0);
