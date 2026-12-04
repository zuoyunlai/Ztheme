#!/usr/bin/env node
/**
 * check:verified —— 语义层对外契约的门禁（同源 + schema + 预算三合一）。
 *
 * 1. 同源门：每份 public/r/verified/<slug>.json 的 ok 必须与 verifyTheme 现算一致。
 *    防「管道变了、JSON 没重新生成」的陈旧发布——契约面发布的是过期结论比不发更糟。
 * 2. schema 门：生成物字段集与 data/verified-schema-snapshot.json 一致（生成器已比对，
 *    这里再查快照文件本身存在且 schema 版本一致，防止快照被手改丢字段）。
 * 3. 覆盖门：verified/ 目录的文件集合必须恰好等于 42 套预设 slug（不多不少）。
 *
 * 用法：npm run check:verified
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { defaultPresets } from "../utils/theme-presets";
import { verifyTheme } from "../utils/theme-verified";

const DIR = join("public", "r", "verified");
const SNAPSHOT = join("data", "verified-schema-snapshot.json");

function main(): void {
  const problems: string[] = [];
  const slugs = Object.keys(defaultPresets).sort();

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
  for (const slug of slugs) {
    const path = join(DIR, `${slug}.json`);
    if (!existsSync(path)) continue;
    const raw = readFileSync(path, "utf8");
    if (statSync(path).size > 4096) problems.push(`${slug}.json 超预算（>4KB）`);

    let doc: { ok?: boolean; schema?: string; source?: { commit?: string } };
    try {
      doc = JSON.parse(raw);
    } catch {
      problems.push(`${slug}.json 不是合法 JSON`);
      continue;
    }
    if (doc.schema !== "ztheme.verified/1") problems.push(`${slug}.json schema 版本不对`);
    if (!doc.source?.commit || doc.source.commit === "unknown") {
      problems.push(`${slug}.json 缺可追溯的 source.commit`);
    }

    const preset = defaultPresets[slug];
    const report = verifyTheme(slug, preset.label ?? slug, preset.styles as never);
    if (doc.ok !== report.ok) {
      problems.push(
        `${slug}.json 的 ok=${String(doc.ok)} 与现算 ${String(report.ok)} 不一致——先 npm run gen:verified`
      );
      continue;
    }
    sameSource += 1;
  }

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
