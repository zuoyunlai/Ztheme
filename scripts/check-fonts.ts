#!/usr/bin/env node
/**
 * 字体可用性快照（切片 E）。
 *
 * 风险：预设里写着 Google Fonts 家族名。家族被改名或下架时，预览会静默 fallback，
 * 主题「看起来还行但不再是它」，而现有门禁一条都抓不到。
 *
 * 做法：维护一份带 checkedAt 的快照，check 时只比对不联网；需要复核时手动 --refresh。
 * 快照分三类：
 *   - families：Google Fonts CSS2 实际返回 200 的家族
 *   - localFamilies：本仓自托管（data/local-fonts.json），由本地文件门禁保证
 *   - systemFamilies：系统自带字体，不做网络复核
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
const LOCAL_MANIFEST = join("data", "local-fonts.json");
const GOOGLE_CSS = "https://fonts.googleapis.com/css2";
const GENERIC = new Set([
  "sans-serif",
  "serif",
  "monospace",
  "system-ui",
  "cursive",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
]);

/**
 * 系统字体：不依赖 Google，也不由本仓自托管。
 * 只列预设里真实出现过的；新增时在此登记，避免每次 refresh 都去网络撞 400。
 */
const SYSTEM_FAMILIES = new Set([
  "Arial",
  "Courier New",
  "Georgia",
  "Helvetica",
  "Menlo",
  "Times New Roman",
  "Verdana",
]);

type Snapshot = {
  checkedAt?: string;
  source?: string;
  families?: string[];
  localFamilies?: string[];
  systemFamilies?: string[];
  unavailable?: { family: string; reason: string }[];
};

const presets = defaultPresets as unknown as Record<
  string,
  { styles: { light?: Record<string, string>; dark?: Record<string, string> } }
>;

/** 取栈里第一个具体家族名（跳过 generic）。 */
function familyOf(stack: unknown): string | null {
  const first = String(stack ?? "").split(",")[0].trim().replace(/^['"]|['"]$/g, "");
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
const allowUnavailable = process.argv.includes("--allow-unavailable");

function readSnapshot(): Snapshot | null {
  if (!existsSync(SNAPSHOT)) return null;
  try {
    return JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Snapshot;
  } catch {
    return null;
  }
}

function readLocalFamilies(): string[] {
  try {
    const manifest = JSON.parse(readFileSync(LOCAL_MANIFEST, "utf8")) as {
      families?: Record<string, unknown>;
    };
    return Object.keys(manifest.families ?? {});
  } catch {
    return [];
  }
}

/** 单个 Google 家族的可用性；网络抖动重试一次。 */
async function checkGoogleFamily(
  family: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const url = GOOGLE_CSS + "?family=" + encodeURIComponent(family).replace(/%20/g, "+") + "&display=swap";
  let lastReason = "unknown";
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      // 不要设置裸 "Mozilla/5.0"：Google Fonts 会挂起/拒绝。用 Node 默认 UA 即可。
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (res.ok) return { ok: true };
      lastReason = "HTTP " + res.status;
    } catch (error) {
      lastReason = String((error as Error).message).slice(0, 80);
    }
  }
  return { ok: false, reason: lastReason };
}

/** 联网复核。单独的 async 函数：仓库的 tsx 以 cjs 输出，顶部 await 不能用。 */
async function refreshSnapshot(): Promise<{ unavailable: number; google: number }> {
  const localFamilies = readLocalFamilies().sort();
  const localSet = new Set(localFamilies);
  const googleFamilies = [...used.keys()]
    .filter((family) => !localSet.has(family) && !SYSTEM_FAMILIES.has(family))
    .sort();
  const systemFamilies = [...used.keys()]
    .filter((family) => SYSTEM_FAMILIES.has(family))
    .sort();

  const available: string[] = [];
  const unavailable: { family: string; reason: string }[] = [];
  for (const family of googleFamilies) {
    const result = await checkGoogleFamily(family);
    if (result.ok) available.push(family);
    else unavailable.push({ family, reason: result.reason });
  }

  writeFileSync(
    SNAPSHOT,
    JSON.stringify(
      {
        $comment:
          "由 scripts/check-fonts.ts --refresh 生成：families=Google Fonts CSS2 可取；localFamilies=本仓自托管；systemFamilies=系统字体。",
        checkedAt: new Date().toISOString().slice(0, 10),
        source: "https://fonts.googleapis.com/css2 + data/local-fonts.json",
        families: available,
        localFamilies,
        systemFamilies,
        unavailable,
      },
      null,
      2
    ) + "\n"
  );

  console.log(
    "[check:fonts] 已刷新 " +
      SNAPSHOT +
      "（Google " +
      available.length +
      " / 本地 " +
      localFamilies.length +
      " / 系统 " +
      systemFamilies.length +
      "，不可用 " +
      unavailable.length +
      "）"
  );
  for (const item of unavailable) console.log("  · " + item.family + "（" + item.reason + "）");
  return { unavailable: unavailable.length, google: available.length };
}

/**
 * 本地自托管字体完整性：清单里每个家族必须有文件、CSS 必须有对应 @font-face。
 *
 * 为什么单独查：自托管之后「字体静默回退」的原因从「Google 下架」变成「文件丢了 /
 * CSS 没生成」，这两种失败都只在运行时表现成「字体不对」，没有报错。
 */
function checkLocalFonts(): void {
  const manifestPath = LOCAL_MANIFEST;
  const cssPath = join("public", "fonts", "local-fonts.css");
  if (!existsSync(manifestPath)) return;

  let manifest: { families?: Record<string, { weights?: string[]; files?: Record<string, string> }> };
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    console.error("[check:fonts] data/local-fonts.json 解析失败：" + String((error as Error).message).slice(0, 120));
    process.exit(1);
  }

  const families = manifest.families as Record<
    string,
    { weights?: string[]; files?: Record<string, string>; css?: string }
  >;
  const names = Object.keys(families);
  if (names.length === 0) return;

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
    return;
  }
  console.error("[check:fonts] 本地字体问题 " + problems.length + " 条：");
  for (const problem of problems) console.error("  × " + problem);
  // 清单/文件/CSS 不一致一定是 bug（运行时表现为字体静默回退），不依赖 --strict 就必须阻断。
  process.exit(1);
}

function main(): void {
  checkLocalFonts();

  const snapshot = readSnapshot();

  if (refresh) {
    refreshSnapshot()
      .then((result) => process.exit(result.unavailable && strict ? 1 : 0))
      .catch((e) => {
        console.error("[check:fonts] 刷新失败：" + String((e as Error).message).slice(0, 200));
        process.exit(1);
      });
    return;
  }

  if (!snapshot || (!Array.isArray(snapshot.families) && !Array.isArray(snapshot.localFamilies))) {
    // 初版快照：以仓库现有字体清单为准，明确标注未经联网复核
    const families = [...used.keys()].sort();
    writeFileSync(
      SNAPSHOT,
      JSON.stringify(
        {
          $comment: "初版快照：来自仓库现有预设的字体清单，未经 Google Fonts API 复核。要复核请跑 --refresh。",
          checkedAt: new Date().toISOString().slice(0, 10),
          source: "repo snapshot（未联网复核）",
          families,
        },
        null,
        2
      ) + "\n"
    );
    console.log("[check:fonts] 已建初版快照 " + SNAPSHOT + "（" + families.length + " 个家族，未联网复核）");
    return;
  }

  const known = new Set([
    ...(snapshot.families ?? []),
    ...(snapshot.localFamilies ?? []),
    ...(snapshot.systemFamilies ?? []),
  ]);
  const unknown = [...used.keys()].filter((f) => !known.has(f)).sort();
  const unavailable = snapshot.unavailable ?? [];

  console.log(
    "[check:fonts] 预设用到 " +
      used.size +
      " 个家族；快照 Google " +
      (snapshot.families?.length ?? 0) +
      " / 本地 " +
      (snapshot.localFamilies?.length ?? 0) +
      " / 系统 " +
      (snapshot.systemFamilies?.length ?? 0) +
      "（" +
      String(snapshot.checkedAt) +
      "，" +
      String(snapshot.source) +
      "）"
  );

  if (unavailable.length) {
    console.error("[check:fonts] 快照记录 " + unavailable.length + " 个不可用家族：");
    for (const item of unavailable) console.error("  × " + item.family + "（" + item.reason + "）");
    if (!allowUnavailable) process.exitCode = 1;
  }

  if (!unknown.length) {
    console.log("[check:fonts] 全部命中快照");
    return;
  }
  console.log("[check:fonts] 快照里没有的家族 " + unknown.length + " 个：");
  for (const f of unknown) console.log("  · " + f + "（用于 " + (used.get(f) ?? []).slice(0, 3).join("、") + "）");
  if (strict) process.exit(1);
}

main();
