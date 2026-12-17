/**
 * APCA 感知对比度（SAPC-98G-4g）——WCAG 之外的第二道门。
 *
 * 颜色解析与 APCA/WCAG 数学统一在 utils/color-core.mjs：本文件与
 * scripts/lib/apca.mjs 共用同一份实现，不再各自维护颜色解析器。
 * 两套阈值仍共用同一份真源（data/preset-checks.json 的 apca 段），数学彼此独立。
 *
 * 存在的理由（2026-11-27 实测）：42 套预设 420 组配对里，WCAG 放行但
 * APCA 正文级（|Lc| < 60）不达标的有 33 组，且全部集中在 dark 模式 ——
 * WCAG 的比值公式在暗底上系统性高估感知对比度。
 */

import { APCA_MIN_LC_BODY, apcaLc, wcagRatio } from "./color-core.mjs";

export {
  APCA_MIN_LC_BODY,
  APCA_VERSION,
  apcaLc,
  toSrgb255,
  wcagRatio,
} from "./color-core.mjs";

type StylesLike =
  | {
      light?: Record<string, unknown>;
      dark?: Record<string, unknown>;
      brands?: Record<string, { light?: Record<string, unknown>; dark?: Record<string, unknown> }>;
    }
  | undefined;
export type ContrastPair = [foreground: string, background: string, min: number];

export type ApcaFinding = { mode: string; pair: string; wcag: number; lc: number };

/**
 * C3-c：WCAG 已放行、但 APCA 未达角色门槛的配对。
 * 已经 WCAG 不过的不重复报 —— 那是 C3-a/C3-b 的事。
 */
/** 某个配对要求的 Lc 门槛：可给固定数字，也可给按配对键解析的函数（角色表）。 */
export type MinLcResolver = number | ((pairKey: string) => number);

export function evaluateThemeContrastApca(
  styles: StylesLike,
  pairs: ContrastPair[],
  minLc: MinLcResolver = APCA_MIN_LC_BODY
): ApcaFinding[] {
  const out: ApcaFinding[] = [];

  const evaluateSet = (mode: string, vars: Record<string, unknown>) => {
    for (const [fg, bg, min] of pairs) {
      const ratio = wcagRatio(vars[fg], vars[bg]);
      if (ratio === null || ratio < min) continue;
      const lc = apcaLc(vars[fg], vars[bg]);
      if (lc === null) continue;
      const abs = Math.abs(lc);
      const need = typeof minLc === "function" ? minLc(fg + "/" + bg) : minLc;
      if (abs >= need) continue;
      out.push({ mode, pair: fg + "/" + bg, wcag: ratio, lc: abs });
    }
  };

  evaluateSet("light", styles?.light ?? {});
  evaluateSet("dark", styles?.dark ?? {});
  for (const [brandId, brand] of Object.entries(styles?.brands ?? {})) {
    if (!brand) continue;
    evaluateSet(`brand:${brandId} light`, brand.light ?? {});
    evaluateSet(`brand:${brandId} dark`, brand.dark ?? {});
  }

  return out;
}
