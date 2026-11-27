/**
 * 对比度求解：把「事后判红」提前成「写盘前就达标」。
 *
 * 只动前景、不动底色 —— 与 2026-11-26 修 C3-a 那 5 条的既有做法一致
 * （从白字改深字，底色未动，观感保持）。位移上限 ±0.09，超出就放弃并原样返回，
 * 宁可保留原值也不为了达标把颜色推到不协调的位置。
 *
 * 只作用于**新产出**（AI 生成）；存量 42 套预设按既有决定保持上游配色。
 */
import { wcagRatio as contrastRatio, toSrgb255 } from "./contrast-apca";

type Oklch = { L: number; C: number; H: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function srgbToOklch(rgb: [number, number, number]): Oklch {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = lin(rgb[0]), g = lin(rgb[1]), b = lin(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + B * B);
  const H = (Math.atan2(B, A) * 180) / Math.PI;
  return { L, C, H: H < 0 ? H + 360 : H };
}

export function toOklch(value: unknown): Oklch | null {
  const rgb = toSrgb255(value);
  return rgb ? srgbToOklch(rgb) : null;
}

export function formatOklch(o: Oklch): string {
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
  const b = toOklch(bg);
  const f = toOklch(fg);
  if (!b || !f) return fg;
  const dir = f.L >= b.L ? 1 : -1;
  for (let step = 0.01; step <= maxShift + 1e-9; step += 0.01) {
    const cand = formatOklch({ L: clamp(f.L + dir * step, 0.02, 0.99), C: f.C, H: f.H });
    const r = contrastRatio(cand, bg);
    if (r !== null && r >= target) return cand;
  }
  return fg;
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
