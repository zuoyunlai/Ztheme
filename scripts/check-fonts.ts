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

import { minify_sync } from "terser";

import { defaultPresets } from "../utils/theme-presets";
import { CJK_FONTS } from "../lib/cjk-fonts";
import { firstConcreteFamily } from "../utils/fonts/stack";
import { POPULAR_FONTS } from "../utils/fonts/popular";
import { FONT_TOKEN_KEYS } from "../utils/token-kinds";
import { buildLivePreviewScript } from "./gen-live-preview";

const SNAPSHOT = join("data", "font-catalog.json");
const LOCAL_MANIFEST = join("data", "local-fonts.json");
const GOOGLE_CSS = "https://fonts.googleapis.com/css2";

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

const presets = defaultPresets;

/** 取栈里第一个具体家族名（跳过 generic 与 UI 关键字）。 */
function familyOf(stack: unknown): string | null {
  return firstConcreteFamily(stack);
}

const used = new Map<string, string[]>();
for (const [slug, p] of Object.entries(presets)) {
  for (const mode of ["light", "dark"] as const) {
    const tokens = p.styles[mode];
    for (const key of FONT_TOKEN_KEYS) {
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

/**
 * picker 首屏的热门字体：预设不引用，但用户点一下就会请求。
 * 快照只覆盖"预设用到的家族"，这批家族以前完全在门禁之外
 * （`Source Serif Pro` 这种改名残留就是从这里漏过去的）。
 */
const picker = new Map<string, string>();
for (const [category, list] of Object.entries(POPULAR_FONTS)) {
  for (const font of list) {
    if (!picker.has(font.family)) picker.set(font.family, "popular:" + category);
  }
}
for (const font of CJK_FONTS) {
  // 系统自带的不请求；有 cssUrl / fontFace 的走自己的分发，不上 Google。
  if (font.system || font.cssUrl || font.fontFace) continue;
  if (!picker.has(font.family)) picker.set(font.family, "cjk");
}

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
  // 预设用到的 + picker 独有的，都要复核：pick 列表是用户真正会点的。
  const referenced = new Set([...used.keys(), ...picker.keys()]);
  const googleFamilies = [...referenced]
    .filter((family) => !localSet.has(family) && !SYSTEM_FAMILIES.has(family))
    .sort();
  const systemFamilies = [...referenced]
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

/**
 * 嵌入件（public/live-preview.js / .min.js）由 scripts/gen-live-preview.ts 从共享模块生成。
 *
 * 为什么整文件比对而不是只比字体表：嵌入件跑在第三方站点、不能 import，
 * 曾经出现过字体表、主题应用口径、阴影公式多处悄悄分叉。现在源码与 min 产物
 * 都必须等于生成器的当前输出，任何共享模块改动后忘记重新生成都会在这里报红。
 */
function checkEmbedArtifacts(): void {
  const embedPath = join("public", "live-preview.js");
  const minPath = join("public", "live-preview.min.js");
  const expectedSource = buildLivePreviewScript();
  const expectedMin = minify_sync(expectedSource, { compress: true, mangle: true }).code ?? "";
  const problems: string[] = [];

  if (!existsSync(embedPath) || readFileSync(embedPath, "utf8") !== expectedSource) {
    problems.push("public/live-preview.js 不是最新（请运行 npm run gen:live-preview）");
  }
  if (
    !existsSync(minPath) ||
    readFileSync(minPath, "utf8").trim() !== expectedMin.trim()
  ) {
    problems.push("public/live-preview.min.js 不是最新（请运行 npm run gen:live-preview）");
  }

  if (problems.length === 0) {
    console.log("[check:fonts] 嵌入件源码与 min 产物均与共享模块同源");
    return;
  }
  console.error("[check:fonts] 嵌入件产物过期：");
  for (const problem of problems) console.error("  × " + problem);
  process.exit(1);
}

function main(): void {
  checkLocalFonts();
  checkEmbedArtifacts();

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

  // 同名家族被分到多条通道 = 分类漂移，一定是 bug（会表现为「以为自托管、其实走 CDN」）。
  const localSet = new Set(snapshot.localFamilies ?? []);
  const googleSet = new Set(snapshot.families ?? []);
  const systemSet = new Set([...(snapshot.systemFamilies ?? []), ...SYSTEM_FAMILIES]);
  const conflicts = [...new Set([...localSet, ...googleSet, ...systemSet])]
    .filter((family) => [localSet, googleSet, systemSet].filter((set) => set.has(family)).length > 1)
    .sort();
  if (conflicts.length) {
    console.error("[check:fonts] 同一家族被分到多条通道（" + conflicts.length + "）：");
    for (const family of conflicts) console.error("  × " + family);
    process.exit(1);
  }

  // picker 独有家族（预设不引用、用户会点击）也必须被快照覆盖。
  const pickerUnknown = [...picker.keys()].filter((f) => !known.has(f)).sort();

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
    console.log("[check:fonts] 预设家族全部命中快照");
  } else {
    console.log("[check:fonts] 快照里没有的家族 " + unknown.length + " 个：");
    for (const f of unknown) console.log("  · " + f + "（用于 " + (used.get(f) ?? []).slice(0, 3).join("、") + "）");
    if (strict) process.exit(1);
  }

  if (pickerUnknown.length === 0) {
    console.log("[check:fonts] picker 家族 " + picker.size + " 个全部命中快照");
    return;
  }
  console.log("[check:fonts] picker 独有、快照里没有的家族 " + pickerUnknown.length + " 个：");
  for (const f of pickerUnknown) console.log("  · " + f + "（" + (picker.get(f) ?? "") + "）");
  if (strict) process.exit(1);
}

main();
