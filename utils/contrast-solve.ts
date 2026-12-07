/**
 * 对比度求解：把「事后判红」提前成「写盘前就达标」。
 *
 * 只动前景、不动底色 —— 与 2026-11-26 修 C3-a 那 5 条的既有做法一致
 * （从白字改深字，底色未动，观感保持）。位移上限 ±0.09，超出就放弃并原样返回，
 * 宁可保留原值也不为了达标把颜色推到不协调的位置。
 *
 * 只作用于**新产出**（AI 生成）；存量 42 套预设按既有决定保持上游配色。
 * 搜索循环在 utils/contrast-l-axis.ts（与品牌派生修复路径共用）。
 */
import { converter } from "culori";

import { wcagRatio as contrastRatio } from "./contrast-apca";
import { walkLightness } from "./contrast-l-axis";

type Oklch = { L: number; C: number; H: number };

const culoriOklch = converter("oklch");
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function formatOklch(o: Oklch): string {
  const f = (n: number, d: number) => Number(n.toFixed(d));
  return "oklch(" + f(o.L, 4) + " " + f(o.C, 4) + " " + f(o.H, 2) + ")";
}

/**
 * 把前景沿亮度往「远离底色」的方向推，直到对比度达标或到达位移上限。
 * 达不到就原样返回 —— 不制造「为了合规而难看」的结果。
 */
export function solveForeground(
  bg: string,
  fg: string,
  target: number,
  maxShift = 0.09
): string {
  const ratio = contrastRatio(fg, bg);
  if (ratio === null || ratio >= target) return fg;
  const b = culoriOklch(bg);
  const f = culoriOklch(fg);
  if (!b || !f || typeof b.l !== "number" || typeof f.l !== "number") return fg;

  const direction = f.l >= b.l ? 1 : -1;
  const solved = walkLightness({
    fg,
    bg,
    target,
    direction,
    step: 0.01,
    maxShift,
    lo: 0.02,
    hi: 0.99,
    ratio: contrastRatio,
    format: (color) =>
      formatOklch({ L: clamp(color.l, 0.02, 0.99), C: color.c, H: color.h ?? 0 }),
  });
  return solved ?? fg;
}

export type SolvePair = [foreground: string, background: string, min: number];

/** 对 id 列表里成对出现的 styles 求解；只改前景键。 */
type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> };

export function solveStyles<T extends StylesLike | undefined>(
  styles: T,
  pairs: SolvePair[],
  maxShift = 0.09
): T {
  if (!styles) return styles;
  const out: Record<string, Record<string, unknown>> = {};
  for (const mode of ["light", "dark"] as const) {
    const src = styles[mode];
    if (!src) continue;
    const next: Record<string, unknown> = { ...src };
    for (const [fgKey, bgKey, min] of pairs) {
      const fg = next[fgKey],
        bg = next[bgKey];
      if (typeof fg !== "string" || typeof bg !== "string") continue;
      next[fgKey] = solveForeground(bg, fg, min, maxShift);
    }
    out[mode] = next;
  }
  return out as T;
}
