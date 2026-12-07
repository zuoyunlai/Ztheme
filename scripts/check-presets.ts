#!/usr/bin/env node --import tsx
/**
 * 预设目录质量门禁（B4）。
 *
 * 检查对象是**已生成的 registry 产物**（public/r/themes/*.json），
 * 不是源文件：产物才是用户真正拿到的东西，也顺带覆盖生成环节。
 *
 * 分级：C1/C2/C4/C5 阻断（exit 1），C3 对比度只告警（exit 0）——
 * 42 个现存预设里可能已有不合格的，直接阻断会让 verify 立刻红。
 *
 * 2026-11-27 起本文件是 .ts（由 tsx 运行）：对比度数学不再自带一份，
 * 统一 import utils/contrast-check.ts；APCA 侧仍走 scripts/lib/apca.mjs，
 * 两者由 data/apca-parity.json 锚定（见 scripts/check-parity.mjs）。
 *
 * 用法：
 *   npm run check:presets                 # 检查 public/r/themes
 *   npm run check:presets -- --dir X      # 检查指定目录（回归测试用）
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { apcaLc, minLcForPair } from "./lib/apca.mjs";
import { contrastRatio, unknownReason } from "../utils/contrast-check";
import { evaluateAdvisoryPair } from "../utils/contrast-nontext";
import { defaultPresets } from "../utils/theme-presets";
import type { AdvisoryPair, ContrastTier } from "../utils/preset-rules";

type Checks = {
  boundary?: number;
  tiers?: Record<string, { min: number; verified: boolean }>;
  pairs: [string, string, number][];
  pairTier?: Record<string, ContrastTier>;
  advisoryPairs?: AdvisoryPair[];
  apca?: { minLc?: number; roles?: Record<string, number>; pairRoles?: Record<string, string> };
};

const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const THEMES_DIR = dirFlag >= 0 ? (args[dirFlag + 1] ?? join("public", "r", "themes")) : join("public", "r", "themes");
const REGISTRY = join(THEMES_DIR, "registry.json");
// 阈值与配对只在 data/preset-checks.json 定义一次，门禁 / 规则接口 / CLI / 判定接口共用
const CHECKS = JSON.parse(readFileSync(join(process.cwd(), "data", "preset-checks.json"), "utf8")) as Checks;

const hard: string[] = [];
const soft: string[] = [];
const c3MustFix: string[] = [];
const c3Unknown: string[] = [];
// C3-c：APCA 第二道门。阈值真源是 preset-checks.json 的 apca 段。
const APCA_MIN_LC = CHECKS.apca?.minLc ?? 60;
const c3Apca: string[] = [];
// C3-n：非文本 1.4.11（只告警，不进 verified）
const c3NonText: string[] = [];

const isKebab = (s: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
// 非颜色令牌：字体、字距、圆角、间距、阴影（letter-spacing 属字距一族）
const NON_COLOR = /(radius|font-|tracking|spacing|letter-|shadow|leading)/;

// 契约结构门：pairs 必须是 [foreground, background, min]，tier 键必须与 pairs 对齐。
// 少一个 min 时 `ratio < undefined` 为 false，配对会静默通过——必须在门禁里拦住。
const pairKeys = new Set<string>();
for (const pair of CHECKS.pairs) {
  if (!Array.isArray(pair) || pair.length !== 3) {
    hard.push("C6 契约配对结构非法（需要 [fg, bg, min]）：" + JSON.stringify(pair));
    continue;
  }
  const [fg, bg, min] = pair;
  if (typeof fg !== "string" || !fg || typeof bg !== "string" || !bg || !Number.isFinite(min)) {
    hard.push("C6 契约配对结构非法（token 或阈值）：" + JSON.stringify(pair));
    continue;
  }
  if (!(fg === "foreground" || fg.endsWith("-foreground") || fg === "primary")) {
    hard.push("C6 契约配对方向错误（第一个应是前景色）：" + fg + "/" + bg);
  }
  pairKeys.add(fg + "/" + bg);
}
for (const key of Object.keys(CHECKS.pairTier ?? {})) {
  if (!pairKeys.has(key)) hard.push("C6 pairTier 含未声明的配对：" + key);
}

// C1-raw：直接看源预设，而不是合并后的 registry。mergePresetWithDefaults 会把
// light 展开进 dark，生成物上的 C1 永远抓不到「dark 缺颜色」。
for (const [name, preset] of Object.entries(defaultPresets)) {
  const light = preset.styles.light ?? {};
  const dark = preset.styles.dark ?? {};
  for (const key of Object.keys(light)) {
    if (!NON_COLOR.test(key) && !(key in dark)) {
      hard.push("C1-raw " + name + "：dark 缺颜色令牌 " + key);
    }
  }
  for (const key of Object.keys(dark)) {
    if (!NON_COLOR.test(key) && !(key in light)) {
      hard.push("C1-raw " + name + "：light 缺颜色令牌 " + key);
    }
  }
}

let registry: { items?: { name?: string }[] };
try {
  registry = JSON.parse(readFileSync(REGISTRY, "utf8")) as { items?: { name?: string }[] };
} catch (e) {
  console.error("[check:presets] 读不到 " + REGISTRY + "：" + String((e as Error).message).slice(0, 120));
  process.exit(1);
}

const items = Array.isArray(registry.items) ? registry.items : [];
const files = readdirSync(THEMES_DIR).filter((f) => f.endsWith(".json") && f !== "registry.json");

// C5-lite：索引与文件一一对应
const indexed = new Set(items.map((i) => String(i.name ?? "")));
const onDisk = new Set(files.map((f) => f.replace(/\.json$/, "")));
for (const name of indexed) if (!onDisk.has(name)) hard.push("C5 " + name + "：索引里有、文件缺失");
for (const name of onDisk) if (!indexed.has(name)) hard.push("C5 " + name + "：文件存在、索引里没有");

const softC1: Record<string, number> = {};

for (const name of onDisk) {
  const file = join(THEMES_DIR, name + ".json");
  let item: { name?: string; cssVars?: { theme?: { label?: string }; light?: Record<string, unknown>; dark?: Record<string, unknown> } };
  try {
    item = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    hard.push("C2 " + name + "：JSON 解析失败");
    continue;
  }

  // C4 命名
  if (!isKebab(name)) hard.push("C4 " + name + "：slug 不是 kebab-case");
  const label = item.cssVars?.theme?.label ?? item.name ?? "";
  if (!label) hard.push("C4 " + name + "：缺 label");

  const light = item.cssVars?.light ?? {};
  const dark = item.cssVars?.dark ?? {};
  const lk = Object.keys(light).sort();
  const dk = Object.keys(dark).sort();

  // C1：颜色令牌必须亮暗成对；非颜色令牌只在一侧出现属正常，记为告警
  const missingInDark = lk.filter((k) => !dk.includes(k));
  const missingInLight = dk.filter((k) => !lk.includes(k));
  const hardDark = missingInDark.filter((k) => !NON_COLOR.test(k));
  const hardLight = missingInLight.filter((k) => !NON_COLOR.test(k));
  if (hardDark.length) hard.push("C1 " + name + "：dark 缺颜色令牌 " + hardDark.slice(0, 3).join(","));
  if (hardLight.length) hard.push("C1 " + name + "：light 缺颜色令牌 " + hardLight.slice(0, 3).join(","));
  for (const k of missingInDark.filter((x) => NON_COLOR.test(x))) softC1[k + "（仅 light 声明）"] = (softC1[k + "（仅 light 声明）"] || 0) + 1;
  for (const k of missingInLight.filter((x) => NON_COLOR.test(x))) softC1[k + "（仅 dark 声明）"] = (softC1[k + "（仅 dark 声明）"] || 0) + 1;

  // C2 值可解析
  for (const [mode, styles] of [["light", light], ["dark", dark]] as const) {
    for (const [key, value] of Object.entries(styles)) {
      if (NON_COLOR.test(key)) continue;
      const v = String(value);
      const isColor = /^(#[0-9a-f]{3,8}|oklch\(|rgba?\(|hsla?\()/i.test(v);
      if (!isColor) hard.push("C2 " + name + "（" + mode + "）：" + key + "=" + v.slice(0, 24) + " 不是合法颜色");
    }
  }

  // C3 对比度（只告警）
  for (const [mode, styles] of [["light", light], ["dark", dark]] as const) {
    for (const [fg, bg, min] of CHECKS.pairs) {
      // 缺令牌不能静默跳过：完整预设（非品牌子集）应当两侧都有。
      // 单侧或两侧缺失都算「无法判定」，否则缺一个键就能让整条配对消失。
      const missing = [fg, bg].filter((k) => !styles[k]);
      if (missing.length) {
        c3Unknown.push(
          name + "（" + mode + "）：" + fg + "/" + bg + " 无法判定（缺令牌 " + missing.join("、") + "）"
        );
        continue;
      }
      const ratio = contrastRatio(styles[fg], styles[bg]);
      if (ratio === null) {
        // 不再静默跳过：解析不了也是事实，必须报出来
        const reasons =
          [unknownReason(styles[fg]), unknownReason(styles[bg])]
            .filter((r) => r !== "无法解析的颜色")
            .join("、") || "无法解析的颜色";
        c3Unknown.push(name + "（" + mode + "）：" + fg + "/" + bg + " 无法判定（" + reasons + "）");
        continue;
      }
      if (ratio >= min) {
        // C3-c：WCAG 已放行，再看 APCA 正文级门槛。
        // 契约顺序是 [foreground, background, min]；APCA 对方向敏感，
        // 必须按前景压背景传参，不能反过来。
        const lc = apcaLc(styles[fg], styles[bg]);
        const need = minLcForPair(CHECKS.apca, fg + "/" + bg);
        if (lc !== null && Math.abs(lc) < need) {
          c3Apca.push(
            name + "（" + mode + "）：" + fg + "/" + bg +
              " WCAG " + ratio.toFixed(2) + " 过，APCA Lc " + Math.abs(lc).toFixed(1) + " < " + need
          );
        }
        continue;
      }
      const tier: ContrastTier = CHECKS.pairTier?.[fg + "/" + bg] ?? (min >= 4.5 ? "text" : "control");
      const label3 = name + "（" + mode + "）：" + fg + "/" + bg + "=" + ratio.toFixed(2);
      // 两档都按 min 硬判（按钮标签是小文本，4.5 是下限），不存在 2.6–3.0 的边界带
      c3MustFix.push(label3 + " < " + min + "（" + (tier === "text" ? "正文级" : "控件级") + "）");
      continue;
    }

    // C3-n：非文本 1.4.11，或逻辑（任一子项达标即算可识别）
    for (const pair of CHECKS.advisoryPairs ?? []) {
      const item = evaluateAdvisoryPair(mode, styles as Record<string, unknown>, pair);
      if (item.outcome === "fail" || item.outcome === "unknown") {
        c3NonText.push(name + "（" + mode + "）：" + pair.id + " " + item.detail + "（" + item.outcome + "）");
      }
    }
  }
}

for (const [k, n] of Object.entries(softC1)) {
  soft.unshift("C1 非颜色令牌「" + k + "」出现在 " + n + " 套预设（继承 :root，可接受）");
}

console.log("[check:presets] 检查 " + onDisk.size + " 个主题文件（" + THEMES_DIR + "）");
if (c3MustFix.length) {
  console.log("[check:presets] C3-a 建议修 " + c3MustFix.length + " 条（正文级 / 控件级 < 4.5）：");
  for (const s of c3MustFix) console.log("  × " + s);
}
if (c3Apca.length) {
  console.log("[check:presets] C3-c APCA 未达正文级 " + c3Apca.length + " 条（WCAG 已放行，|Lc| < " + APCA_MIN_LC + "，只告警）：");
  for (const s of c3Apca) console.log("  · " + s);
}
if (c3NonText.length) {
  console.log("[check:presets] C3-n 非文本未达 3:1 " + c3NonText.length + " 条（1.4.11，或逻辑，只告警，不进 verified）：");
  for (const s of c3NonText.slice(0, 20)) console.log("  · " + s);
  if (c3NonText.length > 20) console.log("  · …另有 " + (c3NonText.length - 20) + " 条");
}
if (c3Unknown.length) {
  console.log("[check:presets] C3-u 无法判定 " + c3Unknown.length + " 条（不算通过，请改用可解析的颜色写法）：");
  for (const s of c3Unknown.slice(0, 20)) console.log("  · " + s);
  if (c3Unknown.length > 20) console.log("  · …另有 " + (c3Unknown.length - 20) + " 条");
}
if (soft.length) {
  console.log("[check:presets] 其他提示 " + soft.length + " 条（不阻断）：");
  for (const s of soft.slice(0, 20)) console.log("  · " + s);
  if (soft.length > 20) console.log("  · …另有 " + (soft.length - 20) + " 条");
}
if (hard.length) {
  console.error("[check:presets] 阻断问题 " + hard.length + " 条：");
  for (const h of hard.slice(0, 30)) console.error("  × " + h);
  if (hard.length > 30) console.error("  × …另有 " + (hard.length - 30) + " 条");
  process.exit(1);
}
console.log(
  "[check:presets] 通过（阻断 0 条；C3-a " + c3MustFix.length + " 条 / C3-c " + c3Apca.length + " 条 / C3-n " + c3NonText.length + " 条 / C3-u " + c3Unknown.length + " 条）"
);
