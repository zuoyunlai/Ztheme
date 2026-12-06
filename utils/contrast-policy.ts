import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { wcagRatio } from "@/utils/contrast-apca";
import { solveForeground } from "@/utils/contrast-solve";
import { PRESET_CHECKS } from "@/utils/preset-rules";

/**
 * 对比度策略（R-04）。
 *
 * 机制来自 iTerm2-Color-Schemes 的 `adjust_colors_for_wcag()`：生成期把不达标的前景
 * 往远离底色的方向推，并在 stderr 打印 `old → new`。它做对的部分是**可审计**与
 * **可关闭**（YAML 里 `wcag_adjust: false`）；做错的部分是**默认开着**——
 * 那等于替作者改配色，且会让「这版为什么和上一版不一样」变得无法归因。
 *
 * 所以这里只取前半：策略是显式参数，默认 `preserve`（一个字节都不动），
 * 只有调用方明确要求 `clamp` 时才改色，并把每一次改动记进 `adjustments`。
 *
 * 判据与配对直接取 `PRESET_CHECKS.pairs`（check:presets 的同一真源），
 * 不在本文件另立阈值。
 */

export type ContrastPolicy = "preserve" | "clamp";

/** 一次钳制改动的完整证据：改前、改后、两次的对比度与门槛。 */
export type ContrastAdjustment = {
  mode: "light" | "dark";
  /** 配对里的底色令牌。 */
  background: string;
  /** 配对里被调整的前景令牌。 */
  foreground: string;
  before: string;
  after: string;
  ratioBefore: number;
  ratioAfter: number;
  min: number;
};

export type ContrastPolicyResult = {
  policy: ContrastPolicy;
  /** preserve 时原样返回入参引用；clamp 时返回新对象，不修改入参。 */
  styles: ThemeStyles;
  adjustments: ContrastAdjustment[];
};

export type ContrastPolicyOptions = {
  /**
   * 前景亮度最大位移。默认 0.5：clamp 是显式授权改色，允许比 AI 链路的
   * ±0.09（`solveForeground` 默认值）走得更远，但仍不无限推到纯黑白。
   */
  maxShift?: number;
};

type Pair = [foreground: string, background: string, min: number];

const pairs = (): Pair[] =>
  (PRESET_CHECKS.pairs as unknown as Pair[]).filter(
    (pair) => Array.isArray(pair) && pair.length >= 3
  );

/** 策略名解析：未知值一律按 preserve，避免拼写错误变成静默改色。 */
export const parseContrastPolicy = (value: string | null | undefined): ContrastPolicy =>
  value === "clamp" ? "clamp" : "preserve";

export function applyContrastPolicy(
  styles: ThemeStyles,
  policy: ContrastPolicy = "preserve",
  options: ContrastPolicyOptions = {}
): ContrastPolicyResult {
  if (policy !== "clamp") {
    return { policy: "preserve", styles, adjustments: [] };
  }

  const maxShift = options.maxShift ?? 0.5;
  const adjustments: ContrastAdjustment[] = [];
  const next: ThemeStyles = { ...styles };

  for (const mode of ["light", "dark"] as const) {
    const source = styles[mode] as Partial<ThemeStyleProps> | undefined;
    if (!source) continue;
    const patched: Partial<ThemeStyleProps> = { ...source };

    for (const [foreground, background, min] of pairs()) {
      const bg = source[background as keyof ThemeStyleProps];
      const fg = source[foreground as keyof ThemeStyleProps];
      if (typeof bg !== "string" || typeof fg !== "string" || !bg || !fg) continue;

      const ratioBefore = wcagRatio(fg, bg);
      if (ratioBefore === null || ratioBefore >= min) continue;

      const after = solveForeground(bg, fg, min, maxShift);
      if (after === fg) continue;
      const ratioAfter = wcagRatio(after, bg);
      if (ratioAfter === null || ratioAfter < min) continue;

      (patched as Record<string, string>)[foreground] = after;
      adjustments.push({
        mode,
        background,
        foreground,
        before: fg,
        after,
        ratioBefore,
        ratioAfter,
        min,
      });
    }

    next[mode] = patched as ThemeStyles[typeof mode];
  }

  return { policy: "clamp", styles: adjustments.length ? next : styles, adjustments };
}
