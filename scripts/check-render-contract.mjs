#!/usr/bin/env node
/**
 * ztheme.render-report/1 契约一致性门禁 + 公开 conformance suite（M3，2026-12-27）。
 *
 * 用法：
 *   node scripts/check-render-contract.mjs [report.json ...]
 * 默认校验 docs/samples/render-report-example.json 与 render-report-cjk-example.json
 * （均为 2026-12-27 由 ztheme-render@0.1.0 真实跑出的报告快照）。
 *
 * 做两件事：
 *   1. 校验传入的真实报告满足契约不变量；
 *   2. 对内建负例做变异（改坏 schema / summary / ok / coverage.glyphs / status / signature /
 *      删 ruleId），断言校验器必须把它们全部判为不合法——证明门会红，不是摆设。
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_FILES = [
  "docs/samples/render-report-example.json",
  "docs/samples/render-report-cjk-example.json",
];

const STATUSES = new Set(["pass", "fail", "unknown"]);
const SCHEMES = new Set(["light", "dark", "both"]);
const SIGNATURE_RE = /^sha256:[0-9a-f]{64}$/;

/** 返回问题数组；空数组表示合法。只做结构性不变量，不重新判定对比度。 */
export function validateRenderReport(report) {
  const problems = [];
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObj(report)) return ["报告不是对象"];
  if (report.schema !== "ztheme.render-report/1") problems.push("schema 必须是 ztheme.render-report/1");
  if (typeof report.runId !== "string" || !report.runId) problems.push("runId 缺失");
  if (typeof report.generatedAt !== "string" || Number.isNaN(Date.parse(report.generatedAt))) problems.push("generatedAt 不是合法时间");

  const engine = report.engine;
  if (!isObj(engine)) problems.push("engine 缺失");
  else {
    for (const key of ["name", "version", "contract", "ruleset"]) {
      if (typeof engine[key] !== "string" || !engine[key]) problems.push("engine." + key + " 缺失");
    }
    if (engine.contract !== "ztheme.render-contract/1") problems.push("engine.contract 必须是 ztheme.render-contract/1");
  }

  const target = report.target;
  if (!isObj(target)) problems.push("target 缺失");
  else {
    if (typeof target.baseUrl !== "string" || !/^https?:\/\//.test(target.baseUrl)) problems.push("target.baseUrl 不合法");
    if (target.profile !== "theme" && target.profile !== "cjk") problems.push("target.profile 必须是 theme/cjk");
    if (!Array.isArray(target.colorSchemes) || target.colorSchemes.length === 0) problems.push("target.colorSchemes 缺失");
  }

  if (!Array.isArray(report.findings)) {
    problems.push("findings 必须是数组");
    return problems;
  }
  const findings = report.findings;

  let pass = 0;
  let fail = 0;
  let unknown = 0;
  findings.forEach((f, i) => {
    if (!isObj(f)) {
      problems.push("findings[" + i + "] 不是对象");
      return;
    }
    if (STATUSES.has(f.status)) {
      if (f.status === "pass") pass += 1;
      else if (f.status === "fail") fail += 1;
      else unknown += 1;
    } else problems.push("findings[" + i + "].status 非法：" + String(f.status));
    if (typeof f.ruleId !== "string" || !f.ruleId) problems.push("findings[" + i + "].ruleId 缺失");
    if (f.severity !== "error") problems.push("findings[" + i + "].severity 必须是 error");
    if (typeof f.signature !== "string" || !SIGNATURE_RE.test(f.signature)) problems.push("findings[" + i + "].signature 不是 sha256:<64hex>");
    for (const key of ["routeId", "path"]) {
      if (typeof f[key] !== "string" || !f[key]) problems.push("findings[" + i + "]." + key + " 缺失");
    }
    // run 级规则（CJK-R4.mode.both）没有具体视口/元素：viewport 允许为空串，其余必须非空。
    if (typeof f.viewport !== "string" || (!f.viewport && f.ruleId !== "CJK-R4.mode.both")) {
      problems.push("findings[" + i + "].viewport 缺失");
    }
    if (!SCHEMES.has(f.colorScheme)) problems.push("findings[" + i + "].colorScheme 非法");
    if (f.locator !== null && f.locator !== undefined) {
      if (!isObj(f.locator) || typeof f.locator.selector !== "string" || typeof f.locator.textSample !== "string") {
        problems.push("findings[" + i + "].locator 形状不对");
      }
    } else if (f.ruleId !== "CJK-R4.mode.both") {
      problems.push("findings[" + i + "].locator 只有 run 级规则可为空");
    }
  });

  const summary = report.summary;
  if (!isObj(summary)) problems.push("summary 缺失");
  else {
    for (const key of ["pass", "fail", "unknown", "total"]) {
      if (typeof summary[key] !== "number" || !Number.isFinite(summary[key])) problems.push("summary." + key + " 不是数字");
    }
    if (summary.pass !== pass) problems.push("summary.pass 与 findings 不一致：" + summary.pass + " vs " + pass);
    if (summary.fail !== fail) problems.push("summary.fail 与 findings 不一致：" + summary.fail + " vs " + fail);
    if (summary.unknown !== unknown) problems.push("summary.unknown 与 findings 不一致：" + summary.unknown + " vs " + unknown);
    if (summary.total !== findings.length) problems.push("summary.total 与 findings.length 不一致");
  }

  const expectedOk = fail > 0 ? false : unknown > 0 ? null : true;
  if (report.ok !== expectedOk) problems.push("ok 与三态汇总不一致：期望 " + expectedOk + "，实际 " + report.ok);

  const coverage = report.coverage;
  if (!isObj(coverage)) problems.push("coverage 缺失");
  else {
    if (coverage.glyphs !== "unchecked") problems.push('coverage.glyphs 必须是 "unchecked"（Q3：v1 不做字形覆盖门禁）');
    if (typeof coverage.truncated !== "boolean") problems.push("coverage.truncated 必须是布尔");
    if (!Array.isArray(coverage.pages) || coverage.pages.length === 0) problems.push("coverage.pages 缺失");
    else if (coverage.truncated === true && !coverage.pages.some((p) => p && p.truncated === true)) {
      problems.push("coverage.truncated=true 但没有任何页 truncated=true");
    }
  }

  const baseline = report.baseline;
  if (isObj(baseline) && baseline.present === true && baseline.updated !== true) {
    for (const key of ["newRegressions", "fixed", "persisting", "newUnknown"]) {
      if (typeof baseline[key] !== "number") problems.push("baseline." + key + " 不是数字");
    }
    if (typeof summary?.newRegressions === "number" && baseline.newRegressions !== summary.newRegressions) {
      problems.push("baseline.newRegressions 与 summary.newRegressions 不一致");
    }
    if (report.baseUrl !== undefined) problems.push("报告顶层不应有 baseUrl（在 target.baseUrl）");
  }

  return problems;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function runNegativeCases(example) {
  const mutations = [
    ["schema 改坏", (r) => { r.schema = "ztheme.render-report/2"; }],
    ["summary.pass 加一", (r) => { r.summary.pass += 1; }],
    ["ok 反转", (r) => { r.ok = !r.ok; }],
    ["coverage.glyphs 改 checked", (r) => { r.coverage.glyphs = "checked"; }],
    ["status 改成 maybe", (r) => { r.findings[0].status = "maybe"; }],
    ["signature 改坏", (r) => { r.findings[0].signature = "not-a-signature"; }],
    ["删 ruleId", (r) => { delete r.findings[0].ruleId; }],
  ];
  const results = [];
  for (const [name, mutate] of mutations) {
    const copy = clone(example);
    mutate(copy);
    const problems = validateRenderReport(copy);
    results.push({ name, caught: problems.length > 0, problems: problems.length });
  }
  return results;
}

function main() {
  const args = process.argv.slice(2);
  const files = args.length > 0 ? args : DEFAULT_FILES;
  let failed = false;
  let firstExample = null;

  for (const rel of files) {
    const path = resolve(process.cwd(), rel);
    if (!existsSync(path)) {
      console.error("FAIL 找不到报告：" + rel);
      failed = true;
      continue;
    }
    let report;
    try {
      report = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      console.error("FAIL " + rel + " 不是合法 JSON：" + String((error && error.message) || error));
      failed = true;
      continue;
    }
    const problems = validateRenderReport(report);
    if (problems.length > 0) {
      console.error("FAIL " + rel + " 契约不通过：");
      for (const p of problems.slice(0, 12)) console.error("  × " + p);
      failed = true;
    } else {
      console.log("OK   " + rel + "（" + report.target.profile + " · " + report.findings.length + " findings）");
    }
    if (!firstExample) firstExample = report;
  }

  if (firstExample) {
    const neg = runNegativeCases(firstExample);
    let uncaught = 0;
    for (const n of neg) {
      console.log((n.caught ? "OK   " : "FAIL ") + "负例已拦截：" + n.name + (n.caught ? "（" + n.problems + " 条问题）" : ""));
      if (!n.caught) uncaught += 1;
    }
    if (uncaught > 0) failed = true;
  }

  console.log(failed ? "== render-report 契约：FAILED" : "== render-report 契约：OK");
  process.exit(failed ? 1 : 0);
}

main();
