import { converter } from "culori";

/**
 * 对比度「沿 OKLCH 亮度轴推前景」的唯一搜索循环。
 *
 * 2026-12-07 之前有两份各写各的实现：生成路径（小步长 ±0.09）与品牌派生
 * 修复路径（大步长 ±0.6、贴边反向），色值格式也不同。这里只抽**搜索循环**，
 * 方向、步长、边界、序列化仍由调用方给：两条路径的语义本就不同，强行统一
 * 参数会改色值；统一的是换算与迭代逻辑，避免「改一处阈值另一处不跟随」。
 */
export type OklchColor = {
  mode: "oklch";
  l: number;
  c: number;
  h?: number;
  alpha?: number;
};

export type WalkLightnessOptions = {
  fg: string;
  bg: string;
  target: number;
  /** 1 提亮 / -1 压暗。由调用方按各自语义决定。 */
  direction: 1 | -1;
  step: number;
  /** 位移上限（含端点）。 */
  maxShift: number;
  lo: number;
  hi: number;
  /** 触边后反向再试一次：底色本身贴边时的兜底（品牌派生用）。 */
  reverseAtEdge?: boolean;
  ratio: (fg: string, bg: string) => number | null;
  format: (color: OklchColor) => string | undefined;
};

const oklch = converter("oklch");
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function walkLightness(options: WalkLightnessOptions): string | null {
  const parsed = oklch(options.fg);
  if (!parsed || typeof parsed.l !== "number") return null;
  const base: OklchColor = {
    mode: "oklch",
    l: parsed.l,
    c: parsed.c ?? 0,
    h: parsed.h,
    alpha: parsed.alpha,
  };
  const startL = base.l;

  for (let step = options.step; step <= options.maxShift + 1e-9; step += options.step) {
    const l = clamp(startL + options.direction * step, options.lo, options.hi);
    const candidate = options.format({ ...base, l });
    if (candidate) {
      const ratio = options.ratio(candidate, options.bg);
      if (ratio !== null && ratio >= options.target) return candidate;
    }
    if (options.reverseAtEdge && (l === options.lo || l === options.hi)) {
      const back = clamp(startL - options.direction * step, options.lo, options.hi);
      const other = options.format({ ...base, l: back });
      if (other) {
        const ratio = options.ratio(other, options.bg);
        if (ratio !== null && ratio >= options.target) return other;
      }
    }
  }
  return null;
}
