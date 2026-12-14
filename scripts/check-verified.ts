#!/usr/bin/env node
/**
 * check:verified —— 语义层对外契约的门禁（同源 + schema + 预算三合一）。
 *
 * 1. 同源门：每份 public/r/verified/<slug>.json 的 ok 与完整结论指纹必须与
 *    verifyTheme / a11yForTheme 现算一致。只比 ok 会漏掉 a11y、CJK、规则明细
 *    的陈旧发布；指纹把整份结论变成可比较的字节。
 * 2. schema 门：生成物字段集与 data/verified-schema-snapshot.json 一致（生成器已比对，
 *    这里再查快照文件本身存在且 schema 版本一致，防止快照被手改丢字段）。
 * 3. 覆盖门：verified/ 目录的文件集合必须恰好等于 42 套预设 slug（不多不少）；
 *    a11y 基线也必须覆盖全部 slug 的 light/dark 两个模式，缺一套就等于
 *    「0 违规」里混进了「没扫过」。
 * 4. 证据门：a11y 基线必须带扫描时间、引擎版本与规则集；source.commit 必须
 *    在本仓库历史中可达。浅克隆或没有 git 时默认降级为告警（本地开发常见），
 *    传入 `--require-source` 则把「无法验证」直接判失败，用于发版/CI 的完整门禁。
 *    `--strict-commit` 额外要求 commit == HEAD，用于发布前把「站点已更新、
 *    证据没重生成」钉死。
 *
 * 用法：npm run check:verified [-- --strict-commit] [-- --require-source]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { defaultPresets } from "../utils/theme-presets";
import { verifyTheme } from "../utils/theme-verified";
import { A11Y_BASELINE, a11yForTheme } from "../utils/a11y-baseline";
import {
  buildVerifiedDoc,
  fingerprintOf,
  type VerifiedChecks,
  type VerifiedDoc,
} from "../utils/verified-doc";

const DIR = join("public", "r", "verified");
const SNAPSHOT = join("data", "verified-schema-snapshot.json");
const REQUIRED_THEME_RULES = ["color-contrast", "target-size"];

/** 在仓里跑 git；失败返回 null（CI 浅克隆、非 git 环境都不算错误）。 */
function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function main(): void {
  const problems: string[] = [];
  const warnings: string[] = [];
  const strictCommit = process.argv.includes("--strict-commit");
  const requireSource = process.argv.includes("--require-source");
  const slugs = Object.keys(defaultPresets).sort();
  const checks = JSON.parse(
    readFileSync(join("data", "preset-checks.json"), "utf8")
  ) as VerifiedChecks;

  // a11y 基线不可能每天重跑；但也不能无限期发布旧结论。
  // 用扫描时间（scannedAt）而不是合并时间（generatedAt）：后者只反映刚才
  // 有人跑了 gen:a11y，报告本身可能是几周前的。
  const evidence = a11yForTheme(slugs[0] ?? "");
  if (!evidence.scannedAt) {
    problems.push("a11y 基线缺 scannedAt（真实扫描时间）：重跑 npm run a11y:baseline");
  }
  const ageSource = evidence.scannedAt ?? evidence.generatedAt;
  const baselineAgeDays = (Date.now() - Date.parse(ageSource)) / 86_400_000;
  if (Number.isFinite(baselineAgeDays) && baselineAgeDays > 30) {
    problems.push(
      `a11y 基线已 ${Math.floor(baselineAgeDays)} 天未更新（${ageSource}）：重跑 npm run a11y:themes && npm run a11y:app && npm run a11y:baseline`
    );
  }

  // 引擎与规则集：没有它们，「0 违规」无法和「没扫」区分。
  const scan = A11Y_BASELINE.scan;
  if (!scan?.engine?.name || !scan.engine.version || scan.engine.version === "unknown") {
    problems.push("a11y 基线缺扫描引擎版本（scan.engine）：重跑 npm run a11y:baseline");
  }
  for (const rule of REQUIRED_THEME_RULES) {
    if (!scan?.themeRules?.includes(rule)) {
      problems.push(`a11y 基线的 themeRules 缺 ${rule}`);
    }
  }

  // 覆盖门（基线侧）：42 套 × light/dark 缺一不可。
  const uncovered = slugs.filter((slug) => {
    const report = a11yForTheme(slug);
    return !report.audited || !report.light || !report.dark;
  });
  if (uncovered.length) {
    problems.push(
      `a11y 基线缺 ${uncovered.length} 套主题的真机结果：` +
        uncovered.slice(0, 5).join("、") +
        (uncovered.length > 5 ? "…" : "")
    );
  }

  if (!existsSync(DIR)) {
    console.error("[check:verified] 缺 public/r/verified：先跑 npm run gen:verified");
    process.exit(1);
  }
  if (!existsSync(SNAPSHOT)) {
    problems.push("缺 data/verified-schema-snapshot.json：先跑 npm run gen:verified");
  }

  const snapshot = existsSync(SNAPSHOT)
    ? (JSON.parse(readFileSync(SNAPSHOT, "utf8")) as { schema?: string; fields?: string[] })
    : null;
  if (snapshot?.schema !== "ztheme.verified/1") {
    problems.push(`快照 schema 版本异常：${String(snapshot?.schema)}`);
  }
  if (!Array.isArray(snapshot?.fields) || snapshot.fields.length === 0) {
    problems.push("快照 fields 为空");
  }

  // 覆盖门：文件集合恰好等于预设集合
  const files = readdirSync(DIR).filter((name) => name.endsWith(".json")).sort();
  const expected = slugs.map((slug) => `${slug}.json`).sort();
  const missing = expected.filter((name) => !files.includes(name));
  const extra = files.filter((name) => !expected.includes(name));
  if (missing.length) problems.push("缺 " + missing.slice(0, 5).join("、") + (missing.length > 5 ? "…" : ""));
  if (extra.length) problems.push("多 " + extra.slice(0, 5).join("、") + (extra.length > 5 ? "…" : ""));

  // 同源门 + 字节预算
  let sameSource = 0;
  const commits = new Set<string>();
  for (const slug of slugs) {
    const path = join(DIR, `${slug}.json`);
    if (!existsSync(path)) continue;
    const raw = readFileSync(path, "utf8");
    if (statSync(path).size > 4096) problems.push(`${slug}.json 超预算（>4KB）`);

    let doc: Partial<VerifiedDoc> & { fingerprint?: string; source?: { commit?: string } };
    try {
      doc = JSON.parse(raw);
    } catch {
      problems.push(`${slug}.json 不是合法 JSON`);
      continue;
    }
    if (doc.schema !== "ztheme.verified/1") problems.push(`${slug}.json schema 版本不对`);
    if (!doc.source?.commit || doc.source.commit === "unknown") {
      problems.push(`${slug}.json 缺可追溯的 source.commit`);
    } else {
      commits.add(doc.source.commit);
    }

    const preset = defaultPresets[slug];
    if (!preset) continue;
    const report = verifyTheme(slug, preset.label ?? slug, preset.styles as never);
    const expectedDoc = buildVerifiedDoc({
      slug,
      generatedAt: String(doc.generatedAt ?? ""),
      commit: String(doc.source?.commit ?? "unknown"),
      checks,
      report,
      a11y: a11yForTheme(slug),
    });
    const expectedFingerprint = fingerprintOf(expectedDoc);

    if (doc.ok !== expectedDoc.ok) {
      problems.push(
        `${slug}.json 的 ok=${String(doc.ok)} 与现算 ${String(expectedDoc.ok)} 不一致——先 npm run gen:verified`
      );
      continue;
    }
    if (!doc.fingerprint || doc.fingerprint !== expectedFingerprint) {
      problems.push(
        `${slug}.json 的结论指纹不一致（a11y/规则/CJK/对比度明细可能陈旧）——先 npm run gen:verified`
      );
      continue;
    }
    sameSource += 1;
  }

  // 追溯门：source.commit 必须真实存在于历史中，否则 reproduce 指向一个查不到的快照。
  // 浅克隆（CI 常见 depth=1）拿不到旧提交，此时跳过而不是误报。
  const head = git(["rev-parse", "HEAD"]);
  if (!head) {
    if (requireSource) {
      problems.push(
        "未检测到 git 历史，无法验证 source.commit（--require-source）"
      );
    } else {
      warnings.push("未检测到 git 历史，跳过 source.commit 可达性检查");
    }
  } else if (git(["rev-parse", "--is-shallow-repository"]) === "true") {
    if (requireSource) {
      problems.push(
        "浅克隆仓库无法验证 source.commit 可达性（--require-source）：先 git fetch --unshallow，" +
          "CI 用 actions/checkout 的 fetch-depth: 0"
      );
    } else {
      warnings.push("浅克隆仓库，跳过 source.commit 可达性检查（发版请加 --require-source）");
    }
    // HEAD 本身在浅克隆里一定存在，--strict-commit 的相等断言不依赖历史深度。
    if (strictCommit) {
      for (const commit of [...commits].sort()) {
        if (commit !== head) {
          problems.push(
            `来源提交 ${commit.slice(0, 12)} ≠ HEAD ${head.slice(0, 12)}：先 npm run gen:verified`
          );
        }
      }
    }
  } else {
    for (const commit of [...commits].sort()) {
      if (git(["cat-file", "-e", `${commit}^{commit}`]) === null) {
        problems.push(`来源提交 ${commit.slice(0, 12)} 在仓库历史中不可达`);
        continue;
      }
      if (commit !== head) {
        if (strictCommit) {
          problems.push(
            `来源提交 ${commit.slice(0, 12)} ≠ HEAD ${head.slice(0, 12)}：先 npm run gen:verified`
          );
        } else {
          warnings.push(`来源提交 ${commit.slice(0, 12)} ≠ HEAD ${head.slice(0, 12)}（发布前加 --strict-commit）`);
        }
      }
    }
  }

  for (const warning of warnings) console.warn("[check:verified] ! " + warning);

  if (problems.length === 0) {
    console.log(
      `[check:verified] ${sameSource}/${slugs.length} 份与现算同源；schema ztheme.verified/1；覆盖恰好 ${slugs.length} 套`
    );
    return;
  }
  console.error(`[check:verified] ${problems.length} 处问题：`);
  for (const problem of problems) console.error("  × " + problem);
  process.exit(1);
}

main();
