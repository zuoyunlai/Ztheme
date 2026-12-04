#!/usr/bin/env node
/**
 * 字体可用性快照（切片 E）。
 *
 * 风险：预设里写着 Google Fonts 家族名。家族被改名或下架时，预览会静默 fallback，
 * 主题「看起来还行但不再是它」，而现有门禁一条都抓不到。
 *
 * 做法：维护一份带 checkedAt 的快照，check 时只比对不联网；需要复核时手动 --refresh。
 * 只有在快照里缺失的家族会被告警（exit 0），加 --strict 才影响退出码。
 *
 * 用法：
 *   node --import tsx scripts/check-fonts.ts            # 比对快照
 *   node --import tsx scripts/check-fonts.ts --refresh  # 联网复核并更新快照
 *   node --import tsx scripts/check-fonts.ts --strict   # 缺字体即 exit 1
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { defaultPresets } from "../utils/theme-presets";

const SNAPSHOT = join("data", "font-catalog.json");
const GENERIC = new Set(["sans-serif", "serif", "monospace", "system-ui", "cursive", "ui-sans-serif"]);

const presets = defaultPresets as unknown as Record<string, { styles: { light?: Record<string, string>; dark?: Record<string, string> } }>;

/** 取栈里第一个具体家族名（跳过 generic）。 */
function familyOf(stack: unknown): string | null {
  const first = String(stack ?? "").split(",")[0].trim();
  if (!first || GENERIC.has(first.toLowerCase())) return null;
  return first;
}

const used = new Map<string, string[]>();
for (const [slug, p] of Object.entries(presets)) {
  for (const mode of ["light", "dark"] as const) {
    const tokens = p.styles[mode] ?? {};
    for (const key of ["font-sans", "font-serif", "font-mono"]) {
      const family = familyOf(tokens[key]);
      if (!family) continue;
      const list = used.get(family) ?? [];
      list.push(slug + "." + mode + "." + key);
      used.set(family, list);
    }
  }
}

const refresh = process.argv.includes("--refresh");
const strict = process.argv.includes("--strict");

function readSnapshot(): { checkedAt?: string; source?: string; families?: string[] } | null {
  if (!existsSync(SNAPSHOT)) return null;
  try {
    return JSON.parse(readFileSync(SNAPSHOT, "utf8"));
  } catch {
    return null;
  }
}

/** 联网复核。单独的 async 函数：仓库的 tsx 以 cjs 输出，顶部 await 不能用。 */
async function refreshSnapshot(): Promise<number> {
  const families = [...used.keys()].sort();
  const missing: string[] = [];
  for (const family of families) {
    const url = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(family).replace(/%20/g, "+") + "&display=swap";
    try {
      const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
      if (!res.ok) missing.push(family + "（HTTP " + res.status + "）");
    } catch (e) {
      missing.push(family + "（" + String((e as Error).message).slice(0, 60) + "）");
    }
  }
  const ok = families.filter((f) => !missing.some((m) => m.startsWith(f + "（")));
  writeFileSync(
    SNAPSHOT,
    JSON.stringify(
      { $comment: "由 scripts/check-fonts.ts --refresh 生成：只收仍在 Google Fonts CSS2 上可取的家族。", checkedAt: new Date().toISOString().slice(0, 10), source: "https://fonts.googleapis.com/css2", families: ok },
      null,
      2
    ) + "\n"
  );
  console.log("[check:fonts] 已刷新 " + SNAPSHOT + "（" + ok.length + " 个家族，缺 " + missing.length + "）");
  for (const m of missing) console.log("  · " + m);
  return missing.length;
}


/**
 * 本地自托管字体完整性：清单里每个家族必须有文件、CSS 必须有对应 @font-face。
 *
 * 为什么单独查：自托管之后「字体静默回退」的原因从「Google 下架」变成「文件丢了 /
 * CSS 没生成」，这两种失败都只在运行时表现成「字体不对」，没有报错。
 */
function checkLocalFonts(strictFlag: boolean): number {
  const manifestPath = join("data", "local-fonts.json");
  const cssPath = join("public", "fonts", "local-fonts.css");
  if (!existsSync(manifestPath)) return 0;

  let manifest: { families?: Record<string, { weights?: string[]; files?: Record<string, string> }> };
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    console.error("[check:fonts] data/local-fonts.json 解析失败：" + String((error as Error).message).slice(0, 120));
    return 1;
  }

  const families = manifest.families as Record<
    string,
    { weights?: string[]; files?: Record<string, string>; css?: string }
  >;
  const names = Object.keys(families);
  if (names.length === 0) return 0;

  const problems: string[] = [];

  for (const [family, entry] of Object.entries(families)) {
    const weights = entry.weights ?? [];
    if (weights.length === 0) problems.push(family + "：清单里没有任何权重");
    for (const weight of weights) {
      const rel = entry.files?.[weight];
      if (!rel) {
        problems.push(family + "@" + weight + "：缺少文件路径");
        continue;
      }
      if (!existsSync(join("public", rel.replace(/^\//, "")))) {
        problems.push(family + "@" + weight + "：文件不存在 " + rel);
      }
    }
    const cssCandidates = [cssPath];
    if (entry.css) cssCandidates.push(join("public", entry.css.replace(/^\//, "")));
    const hasFace = cssCandidates.some((file) => {
      if (!existsSync(file)) return false;
      return readFileSync(file, "utf8").includes('font-family: "' + family + '"');
    });
    if (!hasFace) {
      problems.push(family + "：样式表里没有对应的 @font-face（" + cssCandidates.join(" / ") + "）");
    }
  }

  console.log("[check:fonts] 本地自托管 " + names.length + " 个家族（" + Object.keys(families).join("、") + "）");
  if (problems.length === 0) {
    console.log("[check:fonts] 本地字体清单、文件与 CSS 一致");
    return 0;
  }
  console.error("[check:fonts] 本地字体问题 " + problems.length + " 条：");
  for (const problem of problems) console.error("  × " + problem);
  if (strictFlag) process.exit(1);
  return problems.length;
}

function main(): void {
  checkLocalFonts(process.argv.includes("--strict"));

  const snapshot = readSnapshot();

  if (refresh) {
    refreshSnapshot()
      .then((missing) => process.exit(missing && strict ? 1 : 0))
      .catch((e) => {
        console.error("[check:fonts] 刷新失败：" + String((e as Error).message).slice(0, 200));
        process.exit(1);
      });
    return;
  }

  if (!snapshot || !Array.isArray(snapshot.families)) {
    // 初版快照：以仓库现有字体清单为准，明确标注未经联网复核
    const families = [...used.keys()].sort();
    writeFileSync(
      SNAPSHOT,
      JSON.stringify(
        { $comment: "初版快照：来自仓库现有预设的字体清单，未经 Google Fonts API 复核。要复核请跑 --refresh。", checkedAt: new Date().toISOString().slice(0, 10), source: "repo snapshot（未联网复核）", families },
        null,
        2
      ) + "\n"
    );
    console.log("[check:fonts] 已建初版快照 " + SNAPSHOT + "（" + families.length + " 个家族，未联网复核）");
    return;
  }

  const known = new Set(snapshot.families);
  const unknown = [...used.keys()].filter((f) => !known.has(f)).sort();
  console.log(
    "[check:fonts] 预设共用到 " + used.size + " 个字体家族；快照 " + snapshot.families.length + " 个（" + String(snapshot.checkedAt) + "，" + String(snapshot.source) + "）"
  );
  if (!unknown.length) {
    console.log("[check:fonts] 全部命中快照");
    return;
  }
  console.log("[check:fonts] 快照里没有的家族 " + unknown.length + " 个：");
  for (const f of unknown) console.log("  · " + f + "（用于 " + (used.get(f) ?? []).slice(0, 3).join("、") + "）");
  if (strict) process.exit(1);
}

main();
