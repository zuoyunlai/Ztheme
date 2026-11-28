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
  return m ? parseFloat(m[1]) : 0.5;
};

type Styles = { light?: Record<string, string>; dark?: Record<string, string> };
const presets = defaultPresets as unknown as Record<string, { label?: string; styles: Styles }>;

function family(peak: number, chroma: number) {
  if (chroma < 0.03) return "neutral";
  if (peak < 70 || peak >= 320) return "warm";
  if (peak < 170) return "fresh";
  return "cool";
}

const items = Object.keys(presets)
  .sort()
  .map((slug) => {
    const preset = presets[slug];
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
    return {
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
      source,
    };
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
