#!/usr/bin/env node
/**
 * 面层关系门禁。
 *
 * 查什么：主题里 background → card → popover 这条面层链的关系是否成立——
 *   倒置（两段台阶方向相反）、深色下卡片比底色更暗、写了两个值却看不出台阶。
 * 不查什么：不查颜色好不好看、不查对比度（那是 check:presets 的活），也不改任何数据。
 *
 * 判定在 utils/surface-ladder.ts，阈值与已声明偏离在 data/surface-ladder.json，
 * 两边与 ztheme→DSH 转换器共用同一份口径。
 *
 * 用法：
 *   node --import tsx scripts/check-surface-ladder.ts            # 未声明的破坏 → exit 1
 *   node --import tsx scripts/check-surface-ladder.ts --strict   # 连「待修」「台阶不可见」一起判红
 *   node --import tsx scripts/check-surface-ladder.ts --list     # 连已接受的设计偏离也列出
 *   node --import tsx scripts/check-surface-ladder.ts --json     # 机器可读
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  evaluateSurfaceLadder,
  summarize,
  type SurfaceFinding,
  type SurfaceLadderContract,
} from "../utils/surface-ladder";
import { defaultPresets } from "../utils/theme-presets";

const args = new Set(process.argv.slice(2));
const strict = args.has("--strict");
const list = args.has("--list");
const json = args.has("--json");

const CONTRACT = join(process.cwd(), "data", "surface-ladder.json");

let contract: SurfaceLadderContract;
try {
  contract = JSON.parse(readFileSync(CONTRACT, "utf8")) as SurfaceLadderContract;
} catch (e) {
  console.error(
    "[check:surface] 读不到 " + CONTRACT + "：" + String((e as Error).message).slice(0, 120)
  );
  process.exit(2);
}

if (!Number.isFinite(contract.tolerance) || contract.tolerance <= 0) {
  console.error(
    "[check:surface] 契约里的 tolerance 必须是正数，现在是 " + String(contract.tolerance)
  );
  process.exit(2);
}
if (!Array.isArray(contract.layers) || contract.layers.length < 2) {
  console.error("[check:surface] 契约里的 layers 至少要两级面层");
  process.exit(2);
}

const result = evaluateSurfaceLadder(
  defaultPresets as unknown as Record<
    string,
    { styles?: { light?: Record<string, unknown>; dark?: Record<string, unknown> } }
  >,
  contract
);
const stats = summarize(result.findings);

const icon = (f: SurfaceFinding) => (f.level === "error" ? "×" : f.level === "warn" ? "!" : "·");
const line = (f: SurfaceFinding) =>
  "  " + icon(f) + " " + f.slug + "[" + f.mode + "] " + f.rule + " " + f.pair + "  " + f.detail;

if (json) {
  console.log(
    JSON.stringify(
      {
        contract: {
          tolerance: contract.tolerance,
          layers: contract.layers,
          declared: (contract.deviations ?? []).length,
        },
        cases: result.cases,
        presets: result.presets,
        counts: {
          error: stats.errors.length,
          warn: stats.warns.length,
          accepted: stats.accepted.length,
          open: stats.open.length,
          stale: stats.stale.length,
        },
        findings: result.findings,
      },
      null,
      2
    )
  );
} else {
  console.log(
    "[check:surface] " +
      result.presets +
      " 套、共 " +
      result.cases +
      " 个模式组合，" +
      "容差 ΔL≤" +
      contract.tolerance +
      "，链 " +
      contract.layers.join(" → ")
  );

  if (stats.errors.length) {
    console.log("未声明的关系破坏 " + stats.errors.length + " 条：");
    for (const f of stats.errors) console.log(line(f));
  }
  if (stats.open.length) {
    console.log("已声明待修（open）" + stats.open.length + " 条：");
    for (const f of stats.open) console.log(line(f));
  }
  if (stats.accepted.length && list) {
    console.log("已接受的设计偏离（accepted）" + stats.accepted.length + " 条：");
    for (const f of stats.accepted) console.log(line(f));
  }
  const warns = stats.warns.filter((f) => f.declared?.status !== "open");
  if (warns.length) {
    console.log("提示 " + warns.length + " 条：");
    for (const f of warns) console.log(line(f));
  }
  if (stats.stale.length) {
    console.log("失效的声明 " + stats.stale.length + " 条：");
    for (const f of stats.stale) console.log(line(f));
  }
  if (!result.findings.length) {
    console.log("面层链全部成立：" + contract.layers.join(" → "));
  }
}

const fail =
  stats.errors.length > 0 || (strict && (stats.warns.length > 0 || stats.stale.length > 0));
if (fail) {
  if (!json)
    console.log(
      "[check:surface] 未通过" + (stats.errors.length ? "" : "（--strict 把提示也算作失败）")
    );
  process.exit(1);
}
if (!json) console.log("[check:surface] 通过");
