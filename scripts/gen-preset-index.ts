#!/usr/bin/env node
/**
 * 生成 data/preset-index.json（切片 A 的输入）。
 *
 * 全部从既有数据派生，不新增人工内容：intent 来自规则层，色相/色度来自令牌，
 * 圆角档位与 utils/preset-rules.ts 的 radiusTiers 同阈值。
 *
 * 用法：node --import tsx scripts/gen-preset-index.ts [--check]
 *   --check 只比对不写盘（供 check:catalog 复用）
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

import { toOklch } from "./lib/ai-eval";
import { defaultPresets } from "../utils/theme-presets";
import { getPresetRules, radiusTiers } from "../utils/preset-rules";

const OUT = join("data", "preset-index.json");
const checkOnly = process.argv.includes("--check");

const remOf = (v: unknown): number => {
  const m = String(v ?? "").trim().match(/^([\d.]+)\s*rem$/);
  const raw = m?.[1];
  return raw ? parseFloat(raw) : 0.5;
};

type Styles = { light?: Record<string, string>; dark?: Record<string, string> };
const presets = defaultPresets as unknown as Record<string, { label?: string; styles: Styles }>;

function family(peak: number, chroma: number) {
  if (chroma < 0.03) return "neutral";
  if (peak < 70 || peak >= 320) return "warm";
  if (peak < 170) return "fresh";
  return "cool";
}

/**
 * 派生标签（不改人工内容）。
 *
 * 39/42 套的 intent 是 deriveRules 生成的，里面**没有颜色词**——只有「无衬线标题，圆角 X」。
 * 于是检索只能靠色相数值，语义上永远分不出「咖啡主题」和「粉色主题」。
 * 这里把令牌事实翻成词：色相名、饱和度档、明暗、圆角、字体类型，让检索有词可match。
 */
function tagsOf(input: {
  family: string;
  peak: number;
  chroma: number;
  darkL: number | null;
  lightL: number | null;
  radius: "sharp" | "soft" | "round";
  sans: string;
  serif: string;
}): string[] {
  const tags: string[] = [];
  tags.push(input.family === "warm" ? "暖" : input.family === "cool" ? "冷" : input.family === "fresh" ? "清新" : "中性");
  if (input.chroma < 0.03) tags.push("灰");
  else if (input.peak < 20) tags.push("玫红");
  else if (input.peak < 70) tags.push("棕橙");
  else if (input.peak < 100) tags.push("黄");
  else if (input.peak < 140) tags.push("黄绿");
  else if (input.peak < 175) tags.push("绿");
  else if (input.peak < 215) tags.push("青");
  else if (input.peak < 250) tags.push("蓝");
  else if (input.peak < 290) tags.push("靛");
  else if (input.peak < 330) tags.push("紫");
  else tags.push("玫红");
  if (input.chroma > 0) {
    tags.push(input.chroma < 0.08 ? "低饱和" : input.chroma < 0.18 ? "中饱和" : "高饱和");
  }
  if (input.darkL !== null) tags.push(input.darkL <= 0.2 ? "深色底" : "中性深底");
  if (input.lightL !== null && input.lightL >= 0.95) tags.push("浅色底");
  tags.push(input.radius === "sharp" ? "方角" : input.radius === "round" ? "大圆" : "微圆");
  if (/mono|courier|code/i.test(input.sans) || /mono|courier|code/i.test(input.serif)) tags.push("等宽字");
  if (input.serif && !/^(serif|ui-serif|Times New Roman)$/i.test((input.serif.split(",")[0] ?? "").trim())) tags.push("衬线标题");
  if (input.sans) tags.push("无衬线字");
  return tags;
}

const items = Object.keys(presets)
  .sort()
  .flatMap((slug) => {
    const preset = presets[slug];
    if (!preset) return [];
    const light = preset.styles.light ?? {};
    const dark = preset.styles.dark ?? {};
    const { rules, source } = getPresetRules(slug, preset.label ?? slug, preset.styles);
    const primary = toOklch(light.primary);
    const accent = toOklch(light.accent);
    const lightBg = toOklch(light.background);
    const darkBg = toOklch(dark.background);
    const radiusRem = remOf(light.radius ?? dark.radius);
    // radiusTiers 的 control 档才是「这套主题的圆角性格」
    const tiers = radiusTiers(radiusRem);
    return [{
      slug,
      label: preset.label ?? slug,
      intent: rules.intent,
      hue: {
        family: primary ? family(primary.h, primary.c) : ("neutral" as const),
        peak: primary ? Number(primary.h.toFixed(1)) : 0,
        chroma: primary ? Number(primary.c.toFixed(4)) : 0,
      },
      accent: accent
        ? { family: family(accent.h, accent.c), peak: Number(accent.h.toFixed(1)), chroma: Number(accent.c.toFixed(4)) }
        : null,
      radius: tiers.control === "sm" ? ("sharp" as const) : tiers.control === "md" ? ("soft" as const) : ("round" as const),
      surfaces: {
        lightL: lightBg ? Number(lightBg.l.toFixed(3)) : null,
        darkL: darkBg ? Number(darkBg.l.toFixed(3)) : null,
      },
      fonts: {
        sans: String(light["font-sans"] ?? ""),
        serif: String(light["font-serif"] ?? ""),
        mono: String(light["font-mono"] ?? ""),
      },
      tags: tagsOf({
        family: primary ? family(primary.h, primary.c) : "neutral",
        peak: primary ? primary.h : 0,
        chroma: primary ? primary.c : 0,
        darkL: darkBg ? darkBg.l : null,
        lightL: lightBg ? lightBg.l : null,
        radius: tiers.control === "sm" ? "sharp" : tiers.control === "md" ? "soft" : "round",
        sans: String(light["font-sans"] ?? ""),
        serif: String(light["font-serif"] ?? ""),
      }),
      source,
    }];
  });

let verifiedAt = new Date().toISOString().slice(0, 10);
let previous: { verifiedAt?: string; items?: unknown } | null = null;
if (existsSync(OUT)) {
  try {
    previous = JSON.parse(readFileSync(OUT, "utf8"));
  } catch {
    previous = null;
  }
}
// 内容没变就沿用旧日期：否则每天跑一次生成都会改一个「没有语义的日期」，
// 让 check:catalog 永远红。
if (previous && JSON.stringify(previous.items) === JSON.stringify(items) && previous.verifiedAt) {
  verifiedAt = previous.verifiedAt;
}

const doc = {
  $comment:
    "由 scripts/gen-preset-index.ts 从 utils/theme-presets.ts 与 data/preset-rules.json 派生，勿手改。" +
    "用途：AI 生成前的候选检索（utils/preset-match.ts）。",
  schemaVersion: 1,
  verifiedAt,
  count: items.length,
  items,
};
const text = JSON.stringify(doc, null, 2) + "\n";

if (checkOnly) {
  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (current !== text) {
    console.error("[preset-index] 与源数据不一致：请跑 npm run gen:preset-index");
    process.exit(1);
  }
  console.log("[preset-index] 一致（" + items.length + " 套）");
} else {
  writeFileSync(OUT, text);
  console.log("[preset-index] 已写 " + OUT + "（" + items.length + " 套，verifiedAt " + verifiedAt + "）");
}
