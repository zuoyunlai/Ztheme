#!/usr/bin/env node
/**
 * 目录自述（切片 C）：把「现在到底有多少东西」变成机器可读的一张表。
 *
 * 动机：本仓两次口径事故（25 vs 42 套预设、告警 12 条只列 11 条）都不是算错，
 * 而是没有一个能机器读的「当前数量」。从这里起，文档与 README 里的数字应当引用本文件。
 *
 * 用法：
 *   node --import tsx scripts/gen-catalog-summary.ts            # 写 data/catalog-summary.json
 *   node --import tsx scripts/gen-catalog-summary.ts --check     # 只比对，不一致即 exit 1
 *
 * verifiedAt 只在内容真的变化时更新：否则每天跑一次生成都会改一个没有语义的日期。
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PRESET_CHECKS, PRESET_RULES, assertionsFor, getPresetRules } from "../utils/preset-rules";
import { defaultPresets } from "../utils/theme-presets";
import { LIFECYCLE } from "../utils/preset-lifecycle";

const OUT = join("data", "catalog-summary.json");
const SNAPSHOTS = [
  "utils/theme-presets.ts",
  "data/preset-rules.json",
  "data/preset-checks.json",
  "data/preset-index.json",
  "data/preset-licenses.json",
  "data/local-fonts.json",
  "data/cjk-glyph-coverage.json",
  "data/upstream-palettes.json",
  "data/preset-lifecycle.json",
  "lib/ai/prompts.ts",
  "lib/ai/shortlist.ts",
  "lib/ai/generate-theme/tools.ts",
  "data/ai-eval-cases.json",
];
const checkOnly = process.argv.includes("--check");

const presets = defaultPresets as unknown as Record<string, { label?: string; styles: { light?: Record<string, string>; dark?: Record<string, string> } }>;
const slugs = Object.keys(presets).sort();

/**
 * 逐主题许可台账的规模也进目录自述：它和预设数一样是「现在到底有多少东西」的一部分。
 * 缺文件不算错（未落地的检出），但一旦存在就必须能对上预设数——那由 check:licenses 判。
 */
const LEDGER_PATH = join("data", "preset-licenses.json");
const licenseItems = existsSync(LEDGER_PATH)
  ? (JSON.parse(readFileSync(LEDGER_PATH, "utf8")) as { items?: Record<string, { license?: string }> }).items ?? {}
  : {};
const licenseEntries = Object.entries(licenseItems);

/** 溯源语料规模：未命中 ≠ 原创，所以「比对了多少」必须能被机器读到。 */
const upstreamPath = join("data", "upstream-palettes.json");
const upstreamDoc = existsSync(upstreamPath)
  ? (JSON.parse(readFileSync(upstreamPath, "utf8")) as { palettes?: { colors?: string[] }[] })
  : {};
const upstreamPalettes = upstreamDoc.palettes ?? [];
const upstreamColors = upstreamPalettes.reduce((n, p) => n + (p.colors?.length ?? 0), 0);
const nonRedistributable = licenseEntries.filter(
  ([, entry]) => entry.license === "unknown" || entry.license === "nonfree"
).length;

let assertions = 0;
let curated = 0;
for (const slug of slugs) {
  const p = presets[slug];
  if (!p) continue;
  const { rules, source } = getPresetRules(slug, p.label ?? slug, p.styles);
  if (source === "curated") curated += 1;
  assertions += (rules.assertions ?? assertionsFor(rules, p.styles)).length;
}

const lifecycleEntries = Object.keys(LIFECYCLE).filter((s) => LIFECYCLE[s]?.status === "deprecated");
const aliases = Object.values(LIFECYCLE).reduce((n, v) => n + (v.aliases?.length ?? 0), 0);

const snapshots = Object.fromEntries(
  SNAPSHOTS.map((rel) => {
    const path = join(process.cwd(), rel);
    const hash = existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : "missing";
    return [rel, hash];
  })
);

const counts = {
  presets: slugs.length,
  licenseEntries: licenseEntries.length,
  nonRedistributable,
  upstreamPalettes: upstreamPalettes.length,
  upstreamColors,
  curatedRules: curated,
  derivedRules: slugs.length - curated,
  assertions,
  contrastPairs: Array.isArray(PRESET_CHECKS.pairs) ? PRESET_CHECKS.pairs.length : 0,
  apcaRoles: PRESET_CHECKS.apca?.roles?.length ?? 0,
  deprecatedPresets: lifecycleEntries.length,
  aliases,
  // 只统计人工规则里的（派生的是每套现算，不落盘）
  advisoryTotal: Object.values(PRESET_RULES).reduce((n, r) => n + (r.advisory?.length ?? 0), 0),
  evalCases: ((JSON.parse(readFileSync(join("data", "ai-eval-cases.json"), "utf8")) as { cases?: unknown[] }).cases ?? []).length,
  matchCases: ((JSON.parse(readFileSync(join("data", "preset-match-cases.json"), "utf8")) as { cases?: unknown[] }).cases ?? []).length,
};

/**
 * 每条为 true 的 promotionPolicy 都必须落在「有机器执行」或「明示只有人执行」的其中一边。
 *
 * 动机：promptChangeRequiresEvalReapproval 长期只是**声明**——2026-11-29 两次改了
 * 提示词/工具定义的提交都没被拦住，直到一周后 verify 里冒出一条没人看的提示。
 * 声明与执行之间不能只靠记性，所以把「谁在执行」写进数据，并由门禁校验它还在。
 *
 * 只登记**确实**有机器执行的条目；没有执行点的宁可显式列进 $humanOnly，
 * 也不要随便填一个脚本假装它在管。
 */
const POLICY_ENFORCEMENT: Record<string, string> = {
  promptChangeRequiresEvalReapproval: "check:ai-eval",
  apcaThresholdChangeRequiresParity: "check:parity",
  deprecatedPresetNeedsReplacedByOrReason: "check:lifecycle",
};

const DECLARED_POLICIES = [
  "newAssertionAxisRequiresConsumer",
  "apcaThresholdChangeRequiresParity",
  "deprecatedPresetNeedsReplacedByOrReason",
  "promptChangeRequiresEvalReapproval",
];

const promotionPolicy = {
  $comment: "改这些内容必须同时改消费方，否则不许合入",
  newAssertionAxisRequiresConsumer: true,
  apcaThresholdChangeRequiresParity: true,
  deprecatedPresetNeedsReplacedByOrReason: true,
  promptChangeRequiresEvalReapproval: true,
  /** 策略 → 执行它的 npm script（必须接进 npm run verify）。 */
  $enforcedBy: POLICY_ENFORCEMENT,
  /**
   * 门禁的保证边界：只校验执行点「存在且接进 verify」，
   * 不校验它「真的在管这条策略」——后者机器判不了，仍需人工核对。
   * 对应关系与每条的判据位置见 docs/presets/RULES-AND-LIFECYCLE.md。
   */
  $enforcedByNote:
    "check:catalog 只验证执行点存在且已接入 verify，不验证其语义；映射需人工复核。",
  /** 没有机器执行、只能靠评审人盯着的策略。显式列出来，别让缺口隐形。 */
  $humanOnly: DECLARED_POLICIES.filter((key) => !POLICY_ENFORCEMENT[key]),
};

let verifiedAt = new Date().toISOString().slice(0, 10);
let previous = null;
if (existsSync(OUT)) {
  try {
    previous = JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    previous = null;
  }
}
if (
  previous &&
  JSON.stringify(previous.counts) === JSON.stringify(counts) &&
  JSON.stringify(previous.snapshots) === JSON.stringify(snapshots) &&
  previous.verifiedAt
) {
  verifiedAt = previous.verifiedAt;
}

const doc = { schemaVersion: 1, verifiedAt, counts, snapshots, promotionPolicy };
const text = JSON.stringify(doc, null, 2) + "\n";

if (checkOnly) {
  // 策略 ↔ 执行点：声明为 true 的每条都必须有归属；登记的执行点必须真的存在且接进 verify。
  // 这条检查防的是「策略写着 true，但没有任何东西在执行它」——2026-11-29 就是这么漏的。
  const policies = Object.entries(promotionPolicy)
    .filter(([key, value]) => !key.startsWith("$") && value === true)
    .map(([key]) => key);
  const owners = [...Object.keys(POLICY_ENFORCEMENT), ...promotionPolicy.$humanOnly];
  const unowned = policies.filter((key) => !owners.includes(key));
  if (unowned.length > 0) {
    console.error(
      "[check:catalog] 这些策略声明为 true，却没有登记执行方（$enforcedBy 或 $humanOnly）：" +
        unowned.join("、")
    );
    process.exit(1);
  }

  const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  const verifyChain = pkg.scripts?.verify ?? "";
  for (const [policy, npmScript] of Object.entries(POLICY_ENFORCEMENT)) {
    if (!pkg.scripts?.[npmScript]) {
      console.error(`[check:catalog] ${policy} 登记的执行点 ${npmScript} 不存在于 package.json`);
      process.exit(1);
    }
    if (!verifyChain.includes(`npm run ${npmScript}`)) {
      console.error(`[check:catalog] ${policy} 的执行点 ${npmScript} 没有接进 npm run verify`);
      process.exit(1);
    }
  }

  /**
   * 根 registry 的防陈旧断言。
   *
   * `public/r/registry.json` 曾被当成「没人维护的 legacy 产物」放了 6 天：改名/重配色后
   * 它两次落后（旧 slug、旧色值），而没有任何门禁能发现。自 2026-12-04 起它并入
   * `generate-theme-registry` 的生成链路，这里再补一道集合比对——预设增删改名而忘重跑
   * 生成，会在这里直接红，而不是等有人打开那个 URL 才发现。
   */
  const rootRegistryPath = join(process.cwd(), "public", "r", "registry.json");
  if (existsSync(rootRegistryPath)) {
    const rootNames = new Set(
      (JSON.parse(readFileSync(rootRegistryPath, "utf8")) as { items?: { name?: string }[] }).items
        ?.map((item) => item.name)
        .filter((name): name is string => typeof name === "string") ?? []
    );
    const missing = [...slugs].filter((slug) => !rootNames.has(slug));
    const extra = [...rootNames].filter((name) => !slugs.includes(name));
    if (missing.length || extra.length) {
      console.error(
        "[check:catalog] public/r/registry.json 与预设集合不一致：" +
          (missing.length ? "缺 " + missing.slice(0, 5).join("、") + (missing.length > 5 ? "…" : "") : "") +
          (extra.length ? " 多 " + extra.slice(0, 5).join("、") + (extra.length > 5 ? "…" : "") : "") +
          "；跑 npm run generate-theme-registry 后提交"
      );
      process.exit(1);
    }
  }

  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (current !== text) {
    console.error("[check:catalog] data/catalog-summary.json 与源数据不一致：跑 npm run gen:catalog 后提交");
    process.exit(1);
  }
  console.log("[check:catalog] 一致（" + counts.presets + " 套预设，" + counts.assertions + " 条断言）");
} else {
  writeFileSync(OUT, text);
  console.log("[check:catalog] 已写 " + OUT + "（verifiedAt " + verifiedAt + "）");
  console.log(JSON.stringify(counts));
}
