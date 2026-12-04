#!/usr/bin/env node
/**
 * 预设溯源比对：42 套内置预设 vs 已知开源色板语料，逐值命中。
 *
 * 为什么要有这个：许可台账只能记「我们相信来源是什么」，说不清「凭什么这么记」。
 * 逐值命中把「猜」换成「证据」——命中越多越可能是派生，命中为 0 至少说明
 * 这几套语料里没有它的原样色值。
 *
 * 口径（刻意保守）：
 * - 只算**有彩色**（HSL 饱和度 > 8%、亮度在 5%–95% 之间）。纯黑/纯白/浅灰在
 *   任何语料里都会出现，拿它算命中等于自己给自己加分。
 * - 「命中 ≥ 6 个有彩色」才算疑似派生；4–5 记为部分命中，供人工复核。
 * - 语料覆盖是有限的（见 data/upstream-palettes.json 的 $comment）：
 *   未命中 ≠ 原创。本脚本只提供方向性证据，不替代授权审查。
 *
 * 用法：
 *   npm run audit:provenance
 *   npm run audit:provenance -- --json
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { converter, formatHex, parse } from "culori";

import { defaultPresets } from "../utils/theme-presets";

type Upstream = {
  id: string;
  name: string;
  license: string;
  sourceUrl: string;
  retrievedAt: string;
  colors: string[];
};

type Corpus = { retrievedAt: string; palettes: Upstream[]; $comment?: string };

const toHsl = converter("hsl");

/** 任意 CSS 颜色 → 小写 #rrggbb；无法解析返回 null。 */
const hexOf = (value: string): string | null => {
  const raw = value.trim();
  // 编辑器可能存 Tailwind v3 的裸分量 `217 91% 60%`，culori 不吃，先补壳
  const wrapped = /^[\d.]+(\s+[\d.]+%){2}$/.test(raw) ? `hsl(${raw})` : raw;
  const parsed = parse(wrapped);
  if (!parsed) return null;
  try {
    return formatHex(parsed).toLowerCase();
  } catch {
    return null;
  }
};

/** 有彩色判定：饱和度够、亮度不贴两端。 */
const isChromatic = (hex: string): boolean => {
  const parsed = parse(hex);
  if (!parsed) return false;
  const hsl = toHsl(parsed);
  if (!hsl) return false;
  const s = typeof hsl.s === "number" ? hsl.s : 0;
  const l = typeof hsl.l === "number" ? hsl.l : 0;
  return s > 0.08 && l > 0.05 && l < 0.95;
};

const corpus = JSON.parse(readFileSync(join("data", "upstream-palettes.json"), "utf8")) as Corpus;
const upstreamSets = corpus.palettes.map((palette) => ({
  ...palette,
  set: new Set(palette.colors.map((color) => color.toLowerCase())),
}));

type Row = {
  slug: string;
  label: string;
  colors: number;
  chromatic: number;
  best: { id: string; hits: number; chromaticHits: number } | null;
  perUpstream: { id: string; chromaticHits: number }[];
};

const rows: Row[] = [];

for (const [slug, preset] of Object.entries(defaultPresets)) {
  const styles = (preset as { styles?: { light?: Record<string, unknown>; dark?: Record<string, unknown> } }).styles;
  const values = [...Object.values(styles?.light ?? {}), ...Object.values(styles?.dark ?? {})].filter(
    (value): value is string => typeof value === "string" && value.trim() !== ""
  );

  const hexes = new Set<string>();
  for (const value of values) {
    const hex = hexOf(value);
    if (hex) hexes.add(hex);
  }
  const chromatic = [...hexes].filter(isChromatic);

  const perUpstream = upstreamSets.map((palette) => ({
    id: palette.id,
    chromaticHits: chromatic.filter((hex) => palette.set.has(hex)).length,
  }));

  const best = perUpstream.reduce<Row["best"]>(
    (acc, current) => (!acc || current.chromaticHits > acc.chromaticHits ? { ...current, hits: current.chromaticHits } : acc),
    null
  );

  rows.push({
    slug,
    label: (preset as { label?: string }).label ?? slug,
    colors: hexes.size,
    chromatic: chromatic.length,
    best,
    perUpstream,
  });
}

const strict = process.argv.includes("--strict");
const json = process.argv.includes("--json");

/**
 * 严格模式（门禁用）：命中 ≥6 个有彩色，就必须在台账里留下这条溯源记录。
 *
 * 这是把「许可台账」从纯声明升级成可校验的原因：台账说「MIT / 上游 X」没人能证伪，
 * 而逐值命中能；反过来，命中很强却不在台账里，说明要么漏登记、要么抄了没记。
 * 阈值 6 取得保守——只算有彩色，且语料本身只有六套（见 data/upstream-palettes.json）。
 */
let ledger: { items?: Record<string, { provenance?: { upstream?: string } }> } = {};
try {
  ledger = JSON.parse(readFileSync(join("data", "preset-licenses.json"), "utf8"));
} catch {
  ledger = {};
}
const offenders = rows.filter((row) => {
  const hits = row.best?.chromaticHits ?? 0;
  if (hits < 6) return false;
  return ledger.items?.[row.slug]?.provenance?.upstream !== row.best?.id;
});
if (json) {
  console.log(
    JSON.stringify(
      {
        retrievedAt: corpus.retrievedAt,
        upstreams: corpus.palettes.map((p) => ({ id: p.id, license: p.license, colors: p.colors.length })),
        rows,
      },
      null,
      2
    )
  );
} else {
  console.log(
    "[audit:provenance] 语料：" +
      corpus.palettes.length +
      " 套上游 / " +
      corpus.palettes.reduce((n, p) => n + p.colors.length, 0) +
      " 个色值（" +
      corpus.retrievedAt +
      "）；只统计有彩色"
  );
  console.log("preset                     colors chromatic  best                    hits");
  for (const row of [...rows].sort((a, b) => (b.best?.chromaticHits ?? 0) - (a.best?.chromaticHits ?? 0))) {
    const bestId = row.best?.id ?? "-";
    const hits = row.best?.chromaticHits ?? 0;
    console.log(
      row.slug.padEnd(26) +
        String(row.colors).padStart(6) +
        String(row.chromatic).padStart(10) +
        "  " +
        bestId.padEnd(24) +
        String(hits).padStart(4)
    );
  }
  const strong = rows.filter((row) => (row.best?.chromaticHits ?? 0) >= 6);
  const partial = rows.filter((row) => {
    const hits = row.best?.chromaticHits ?? 0;
    return hits >= 4 && hits < 6;
  });
  console.log(
    "[audit:provenance] 疑似派生（≥6 有彩色命中）：" +
      (strong.length ? strong.map((row) => row.slug + "→" + row.best?.id + "(" + row.best?.chromaticHits + ")").join("、") : "无")
  );
  console.log(
    "[audit:provenance] 部分命中（4–5）：" + (partial.length ? partial.map((row) => row.slug).join("、") : "无")
  );
  console.log("[audit:provenance] 未命中 ≠ 原创；语料覆盖见 data/upstream-palettes.json 的 $comment");

  if (strict) {
    if (offenders.length) {
      console.error(
        "[audit:provenance] 失败：" + offenders.length + " 套命中强但台账没有对应 provenance —— " +
          offenders.map((row) => row.slug + "→" + row.best?.id + "(" + row.best?.chromaticHits + ")").join("、")
      );
      console.error(
        "  处理：确认来源后在 data/preset-licenses.json 该条加 " +
          '\"provenance\": { \"upstream\": \"<语料 id>\", \"chromaticHits\": <n>, \"checkedAt\": \"YYYY-MM-DD\" }，' +
          "并把 license 改成上游的 SPDX。"
      );
      process.exit(1);
    }
    console.log("[audit:provenance] 通过：强命中 " +
      rows.filter((row) => (row.best?.chromaticHits ?? 0) >= 6).length + " 套均已在台账登记 provenance");
  }
}
