#!/usr/bin/env node
/**
 * 语义层对外契约 V1：把 42 套预设的验证结论静态化为
 *   public/r/verified/<slug>.json   （单套完整结论）
 *
 * 「只读合成，不自算」：结论全部来自 utils/theme-verified 的 verifyTheme /
 * composeVerification（与站点门禁、CLI、徽章同一份），这里只做发布器。
 * 「解析不了算未通过」的假绿防线原样继承——unknown 非空则 ok=false。
 *
 * schema 快照：data/verified-schema-snapshot.json 记录 v1 的顶层与各腿字段集；
 * check:verified 用它做漂移门（只增可过，删/改名即红，须升 schema 版本）。
 *
 * 用法：npm run gen:verified
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { defaultPresets } from "../utils/theme-presets";
import { a11yForTheme } from "../utils/a11y-baseline";
import { verifyTheme } from "../utils/theme-verified";

const OUT = join("public", "r", "verified");
const SNAPSHOT = join("data", "verified-schema-snapshot.json");
const SCHEMA = "ztheme.verified/1";

/** 与 VerificationReport 对齐的 v1 顶层字段集（快照门比对用）。 */
const V1_FIELDS = [
  "schema",
  "slug",
  "generatedAt",
  "source",
  "ok",
  "badgeState",
  "contrast",
  "rules",
  "cjk",
  "a11y",
  "reproduce",
];

function gitSha(): string {
  try {
    return execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  } catch {
    // 无 git 环境（如某些 CI checkout）也要能生成，只是少一个可追溯字段
    return "unknown";
  }
}

function main(): void {
  const commit = gitSha();
  const checks = JSON.parse(readFileSync(join("data", "preset-checks.json"), "utf8")) as {
    version?: string;
    boundary?: number;
    apca?: { version?: string };
  };
  const checksVersion = String(checks.version ?? "unknown");
  const apcaVersion = String(checks.apca?.version ?? "unknown");
  const generatedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  mkdirSync(OUT, { recursive: true });
  // 清掉旧文件：改名/删预设后，陈旧 JSON 不能留在发布目录里装作还有效
  for (const entry of readdirSync(OUT)) {
    if (entry.endsWith(".json")) rmSync(join(OUT, entry));
  }

  const reports: Record<string, unknown> = {};
  const fieldSets: string[] = [];

  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const label = preset.label ?? slug;
    const report = verifyTheme(slug, label, preset.styles as never);

    // 徽章三态与 /r/themes/<id>/badge 同源（badgeStateOf 的语义）：
    // verified / failing / unverified（有 unknown 无失败时不能算通过）
    const failureCount =
      report.contrast.fails.length +
      report.rules.failed.length +
      (report.cjk.ok ? 0 : 1);
    const unknownCount = report.contrast.unknown.length;
    const badgeState = report.ok
      ? "verified"
      : failureCount > 0
        ? "failing"
        : unknownCount > 0
          ? "unverified"
          : "failing";

    const doc = {
      schema: SCHEMA,
      slug,
      generatedAt,
      source: { commit, checksVersion, apcaVersion },
      ok: report.ok,
      badgeState,
      contrast: {
        ok: report.contrast.ok,
        fails: report.contrast.fails,
        unknown: report.contrast.unknown,
        accepted: report.contrast.accepted,
        expired: report.contrast.expired,
        boundary: checks.boundary,
      },
      rules: { ok: report.rules.ok, basis: report.rules.basis, failed: report.rules.failed },
      cjk: { ok: report.cjk.ok, checks: report.cjk.checks },
      a11y: a11yForTheme(slug),
      reproduce: `POST {base}/r/check with /r/themes/${slug} tokens`,
    };

    const keys = Object.keys(doc).sort().join(",");
    if (!fieldSets.includes(keys)) fieldSets.push(keys);
    reports[slug] = doc;

    const target = join(OUT, `${slug}.json`);
    writeFileSync(target, JSON.stringify(doc, null, 2) + "\n");
  }

  // 字节预算：单套 ≤4KB（结论是指纹不是明细，明细用 reproduce 指针）
  for (const [slug, doc] of Object.entries(reports)) {
    const bytes = Buffer.byteLength(JSON.stringify(doc));
    if (bytes > 4096) {
      console.error(`[gen:verified] ${slug}.json 超预算：${bytes}B > 4KB`);
      process.exitCode = 1;
    }
  }

  // schema 快照门的数据：字段集与版本
  const snapshot = {
    schema: SCHEMA,
    fields: V1_FIELDS,
    generatedAt,
    note: "check:verified 比对生成物字段集与此处一致；删/改字段须升 schema 版本并更新本快照",
  };
  const previous = existsSync(SNAPSHOT)
    ? JSON.parse(readFileSync(SNAPSHOT, "utf8"))
    : null;
  const snapshotComparable = { schema: snapshot.schema, fields: snapshot.fields };
  if (
    previous &&
    JSON.stringify({ schema: previous.schema, fields: previous.fields }) !==
      JSON.stringify(snapshotComparable)
  ) {
    console.error(
      `[gen:verified] schema 快照漂移：${SNAPSHOT} 记录的字段集与本代生成物不一致（${fieldSets.join(" | ")}）。删/改字段须升 schema 版本并更新快照。`
    );
    process.exitCode = 1;
  }
  writeFileSync(SNAPSHOT, JSON.stringify(snapshot, null, 2) + "\n");

  const count = Object.keys(reports).length;
  console.log(
    `[gen:verified] 已写 ${count} 份 → ${OUT}（schema ${SCHEMA}，checks ${checksVersion}，apca ${apcaVersion}）`
  );
}

main();
