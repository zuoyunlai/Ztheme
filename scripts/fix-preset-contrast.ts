#!/usr/bin/env node --import tsx
/**
 * 把 42 套内置预设对齐 11 组对比度契约（一次性修色 + 可复跑的 --check）。
 *
 * 策略（设计文档 §6.1）：
 * - 中性底的文字配对（muted-foreground/muted 等）改**字色**；
 * - 彩色面（destructive / accent / sidebar-primary / sidebar-accent）压**底色**，
 *   因为「白字压彩底」是设计惯例，翻字会变成黑字按钮；
 * - primary / secondary 沿用 2026-11-26 的翻字决策。
 *
 * 改的是 `utils/theme-presets.ts` 的源码行（唯一源头），不手改 public/r/themes 产物。
 * 行级定位 + 每处断言命中 1 次；任何一条对不上就整体中止，绝不部分写入。
 *
 * 用法：
 *   node --import tsx scripts/fix-preset-contrast.ts --check   # 只报缺口
 *   node --import tsx scripts/fix-preset-contrast.ts --write   # 写回源码
 */
import { readFileSync, writeFileSync } from "node:fs";

import { converter, formatCss, formatHex, parse } from "culori";

import { contrastRatio } from "../utils/contrast-check";
import { PRESET_CHECKS } from "../utils/preset-rules";
import { defaultPresets } from "../utils/theme-presets";

/**
 * 「白字压彩底」型按钮面：压底色（保住白字惯例）。
 * 其余彩面（accent / sidebar-accent）是**细底纹面**，其 foreground 就是文字——
 * 把它们翻成深色会让浅色主题的 hover 变黑块，所以优先改字色。
 */
const PREFER_BACKGROUND = new Set(["destructive", "sidebar-primary"]);
/** 只为拿到安全余量：最终仍以写进文件的 hex 复算。 */
const MARGIN = 0.01;
const SOURCE = "utils/theme-presets.ts";

const oklch = converter("oklch");

function push(start: string, other: string, min: number): { hex: string; delta: number } | null {
  const parsed = parse(start);
  if (!parsed) return null;
  const base = oklch(parsed);
  if (!base || base.l === undefined) return null;
  for (const dir of [1, -1] as const) {
    for (let step = 0.005; step <= 0.95 + 1e-9; step += 0.005) {
      const l = base.l + dir * step;
      if (l < 0 || l > 1) break;
      const cand = formatCss({ ...base, l, mode: "oklch" });
      if (!cand) continue;
      const hex = formatHex(cand);
      if (!hex) continue;
      const ratio = contrastRatio(hex, other);
      if (ratio !== null && ratio >= min + MARGIN) return { hex, delta: step };
    }
  }
  return null;
}

type Edit = {
  slug: string;
  mode: "light" | "dark";
  token: string;
  before: string;
  after: string;
  pair: string;
  ratioBefore: number;
  ratioAfter: number;
};

/**
 * 某些 token 同时承担两种角色，只能固定改另一侧。
 *
 * `primary` 既是按钮底色（白字压上来）又是链接文字色（压背景）。暗色模式下这两个要求
 * 方向相反，没法同时满足——所以：链接那对只动 primary，按钮那对只动 primary-foreground。
 * 结果是暗色模式的按钮变成深色字，与 shadcn 官方 dark 主题一致。
 */
const FORCE_TOKEN: Record<string, string> = {
  "primary/background": "primary",
  "primary-foreground/primary": "primary-foreground",
};

const editsByKey = new Map<string, Edit>();
const unfixable = new Set<string>();

for (const [slug, preset] of Object.entries(defaultPresets)) {
  const styles = preset.styles as unknown as Record<
    "light" | "dark",
    Record<string, string> | undefined
  >;
  for (const mode of ["light", "dark"] as const) {
    const set = styles[mode];
    if (!set) continue;
    const working = { ...set };

    // 不动点迭代：修完 primary/background 可能让主按钮那对失效，再来一轮
    for (let pass = 0; pass < 10; pass++) {
      let changed = 0;
      for (const [fgKey, bgKey, min] of PRESET_CHECKS.pairs) {
        const fg = working[fgKey];
        const bg = working[bgKey];
        if (fg === undefined || bg === undefined) {
          unfixable.add(slug + " " + mode + " " + fgKey + "/" + bgKey + "（令牌缺失）");
          continue;
        }
        const before = contrastRatio(fg, bg);
        if (before === null) {
          unfixable.add(slug + " " + mode + " " + fgKey + "/" + bgKey + "（无法判定）");
          continue;
        }
        if (before >= min) continue;

        const forced = FORCE_TOKEN[fgKey + "/" + bgKey];
        const baseAttempts: { target: string; other: string }[] = PREFER_BACKGROUND.has(bgKey)
          ? [
              { target: bgKey, other: fgKey },
              { target: fgKey, other: bgKey },
            ]
          : [
              { target: fgKey, other: bgKey },
              { target: bgKey, other: fgKey },
            ];
        const attempts: { target: string; other: string }[] = forced
          ? [
              { target: forced, other: forced === fgKey ? bgKey : fgKey },
              // 亮色模式下 primary 压深对「链接」和「按钮」同向，强制目标够不到时允许退一步
              // 改另一侧；暗色模式方向相反，退让会来回震荡，所以只认强制目标
              ...(mode === "light"
                ? baseAttempts.filter((attempt) => attempt.target !== forced)
                : []),
            ]
          : baseAttempts;

        const candidates = attempts
          .map((attempt) => {
            const targetColor = working[attempt.target];
            const otherColor = working[attempt.other];
            if (targetColor === undefined || otherColor === undefined) return null;
            const result = push(targetColor, otherColor, min);
            return result ? { ...attempt, ...result } : null;
          })
          .filter((c): c is { target: string; other: string; hex: string; delta: number } => c !== null);

        if (!candidates.length) {
          unfixable.add(slug + " " + mode + " " + fgKey + "/" + bgKey + "（推不动，" + before.toFixed(2) + "）");
          continue;
        }

        const fallbackCandidate = candidates[0]!;
        const chosen = forced
          ? fallbackCandidate
          : PREFER_BACKGROUND.has(bgKey)
            ? (candidates.find((c) => c.target === bgKey) ?? fallbackCandidate)
            : candidates.reduce((a, b) => (b.delta < a.delta ? b : a));

        const target = chosen.target;
        const key = slug + "|" + mode + "|" + target;
        const previous = editsByKey.get(key);
        working[target] = chosen.hex;
        changed += 1;
        editsByKey.set(key, {
          slug,
          mode,
          token: target,
          // 第一次记录时留源码里的原值；之后同一 token 被再推一次只更新 after
          before: previous ? previous.before : (set[target] ?? ""),
          after: chosen.hex,
          pair: fgKey + "/" + bgKey,
          ratioBefore: previous ? previous.ratioBefore : before,
          ratioAfter: contrastRatio(working[fgKey], working[bgKey]) ?? min,
        });
      }
      if (!changed) break;
    }
  }
}

const edits: Edit[] = [...editsByKey.values()];

const write = process.argv.includes("--write");
const changesBySlug = new Map<string, number>();
for (const edit of edits) changesBySlug.set(edit.slug, (changesBySlug.get(edit.slug) ?? 0) + 1);

console.log(
  "[fix-preset-contrast] " + edits.length + " 处改动，涉及 " + changesBySlug.size + " 套主题；修不动 " + unfixable.size + " 处"
);
for (const byPair of groupBy(edits, (e) => e.pair)) {
  console.log("  " + byPair[0] + " × " + byPair[1].length);
}

if (unfixable.size) {
  console.error("[fix-preset-contrast] 有修不动的：");
  for (const s of unfixable) console.error("  × " + s);
  process.exit(1);
}

if (!edits.length) {
  console.log("[fix-preset-contrast] 已全部达标，无需改动");
  process.exit(0);
}

if (!write) {
  console.log("[fix-preset-contrast] --check：以上为待改项，未写盘");
  process.exit(1);
}

// ---- 行级重写：主题块 → 模式块 → 精确 token 行 ----
const lines = readFileSync(SOURCE, "utf8").split("\n");
let slug: string | null = null;
let mode: string | null = null;
const index = new Map<string, number[]>();

for (let i = 0; i < lines.length; i++) {
  const line = lines[i] ?? "";
  const slugMatch = /^  "?([a-z0-9-]+)"?: \{$/.exec(line);
  if (slugMatch) {
    slug = slugMatch[1] ?? null;
    mode = null;
    continue;
  }
  const modeMatch = /^      (light|dark): \{$/.exec(line);
  if (modeMatch) {
    mode = modeMatch[1] ?? null;
    continue;
  }
  if (/^      \},?$/.test(line) || /^    \},?$/.test(line) || /^  \},?$/.test(line)) {
    if (/^      \},?$/.test(line)) mode = null;
    if (/^  \},?$/.test(line)) slug = null;
    continue;
  }
  const tokenMatch = /^        ("?)([a-z0-9-]+)\1: "([^"]*)"(,?)$/.exec(line);
  const token = tokenMatch?.[2];
  if (tokenMatch && slug && mode && token) {
    const key = slug + "|" + mode + "|" + token;
    const bucket = index.get(key) ?? [];
    bucket.push(i);
    index.set(key, bucket);
  }
}

let applied = 0;
for (const edit of edits) {
  const key = edit.slug + "|" + edit.mode + "|" + edit.token;
  const hits = index.get(key) ?? [];
  if (hits.length !== 1) {
    console.error("[fix-preset-contrast] 定位失败：" + key + " 命中 " + hits.length + " 行，已中止（未写盘）");
    process.exit(1);
  }
  const i = hits[0]!;
  // 注意 $2：分组 1 是值，分组 2 才是行尾逗号。写错会把旧值拼回行尾并把文件弄坏。
  const original = lines[i] ?? "";
  const updated = original.replace(/: "([^"]*)"(,?)$/, ': "' + edit.after + '"$2');
  if (updated === original) {
    console.error("[fix-preset-contrast] 行未变化：" + key + "（" + original.trim() + "），已中止");
    process.exit(1);
  }
  lines[i] = updated;
  applied += 1;
}

if (applied !== edits.length) {
  console.error("[fix-preset-contrast] 只应用了 " + applied + " / " + edits.length + "，已中止（未写盘）");
  process.exit(1);
}

writeFileSync(SOURCE, lines.join("\n"), "utf8");
console.log("[fix-preset-contrast] 已写入 " + SOURCE + "：" + applied + " 处");

function groupBy<T>(items: T[], keyOf: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const bucket = map.get(key) ?? [];
    bucket.push(item);
    map.set(key, bucket);
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
}
