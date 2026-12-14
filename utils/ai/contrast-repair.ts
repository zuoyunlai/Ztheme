import { converter, formatCss } from "culori";

import type { ThemeStyles } from "@/types/theme";
import { contrastRatio } from "@/utils/contrast-check";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { isColorToken } from "@/utils/token-kinds";

/**
 * AI 产出的配色**落地前先过对比度闸门**，能修就修。
 *
 * 背景（2026-11-27 实测）：AI 路径只做了 sanitizeThemeStyles——非法色会回退并提示，
 * 但**低对比度不会被发现**。用户看到的「AI 生成结果」在质量上与手工做的没有差别，
 * 于是模型稳定地交出白字压浅灰这种 1.61:1 的配对。
 *
 * 设计取舍：
 * - 只改**被判不合格那一对里的前景色**，其余令牌一个不动（用 ops 里的令牌级 diff 验）；
 * - 修的顺序按 PRESET_CHECKS 的配对顺序，一次一对、修完立即复测，避免互相抵消；
 * - 修不动就如实报 remaining，不编造「已达标」。
 */
export type ContrastRepair = {
  /** light | dark | brand:<id>:light … */
  scope: string;
  /** primary-foreground/primary */
  pair: string;
  before: string;
  after: string;
  ratioBefore: number;
  ratioAfter: number;
};

export type ContrastRepairResult = {
  styles: ThemeStyles;
  repairs: ContrastRepair[];
  /** 修完仍不达标或无法判定（给用户看，指名到配对） */
  remaining: string[];
};

type TokenSet = Record<string, unknown>;
type ColorConstraint = { bg: string; min: number };

const oklch = converter("oklch");

/**
 * 这些底色同时是「按钮面」：白字压上去时，优先把底色推深/推浅，
 * 而不是把白字改灰。否则同一个 primary 还会被 `primary/background` 反向修回去，
 * 两对互相抵消。
 */
const PREFER_BACKGROUND = new Set(["primary", "secondary", "destructive", "sidebar-primary", "sidebar-accent"]);

/** 同一前景令牌被多组配对共用（muted-foreground 同时压 muted/background/card/popover），
 *  单轮逐对覆盖会互相拆台；多跑几轮直到不再变化，正常 1–2 轮即收敛。 */
const MAX_PASSES = 12;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 把颜色沿 OKLCH 的 L 轴推，直到同时满足所有约束（可多背景）；两个方向都试，取位移更小的解。
 *
 * 用 OKLCH 而不是 HSL：HSL 的 l 在不同色相下感知亮度差很大，
 * 「把 l 调 20%」在白/黄上几乎看不出、在蓝上直接跳档。
 * 推到边界仍不达标时回退到纯黑/纯白 —— 任意底色与黑或白至少有一个 ≥ 4.5，
 * 保证可控范围内的配色一定能过阈值。
 */
function solveAgainst(value: string, constraints: ColorConstraint[]): string | null {
  const parsed = oklch(value);
  if (!parsed || typeof parsed.l !== "number") return null;
  const passes = (candidate: string) =>
    constraints.every(({ bg, min }) => {
      const ratio = contrastRatio(candidate, bg);
      return ratio !== null && ratio >= min;
    });
  if (passes(value)) return value;

  const base = {
    mode: "oklch" as const,
    l: parsed.l,
    c: parsed.c ?? 0,
    h: parsed.h ?? 0,
    alpha: parsed.alpha,
  };
  let best: { value: string; shift: number } | null = null;
  for (const dir of [1, -1] as const) {
    for (let step = 0.01; step <= 1 + 1e-9; step += 0.01) {
      const l = clamp(base.l + dir * step, 0, 1);
      if (l === base.l) break;
      const candidate = formatCss({ ...base, l });
      if (candidate && passes(candidate)) {
        if (!best || step < best.shift) best = { value: candidate, shift: step };
        break;
      }
      if (l === 0 || l === 1) break;
    }
  }
  if (best) return best.value;

  for (const fallback of ["#000000", "#ffffff"]) {
    if (passes(fallback)) return fallback;
  }
  return null;
}

function repairSet(
  scope: string,
  set: TokenSet,
  pairs: readonly [string, string, number][],
  boundary: number,
  repairs: ContrastRepair[],
  remaining: string[]
) {
  const thresholdOf = (min: number) => Math.max(min, boundary + 0.01);

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let changed = false;
    for (const [fgKey, bgKey, min] of pairs) {
      if (!(fgKey in set) || !(bgKey in set)) continue;
      const fg = set[fgKey];
      const bg = set[bgKey];
      const ratio = contrastRatio(fg, bg);
      if (ratio === null || ratio >= min) continue;
      if (
        typeof fg !== "string" ||
        typeof bg !== "string" ||
        !isColorToken(fgKey) ||
        !isColorToken(bgKey)
      ) {
        continue;
      }

      const threshold = thresholdOf(min);
      let changedKey: string | null = null;
      let changedAfter: string | null = null;

      if (PREFER_BACKGROUND.has(bgKey)) {
        const candidateBg = solveAgainst(bg, [{ bg: fg, min: threshold }]);
        let acceptBg = candidateBg !== null;
        // primary 同时是 primary-foreground/primary 的底色和 primary/background 的前景：
        // 改它之前先确认不会把另一对拆坏，否则改为调整前景，避免两对互相抵消。
        if (acceptBg && candidateBg && bgKey === "primary" && "background" in set) {
          const primaryBgPair = pairs.find(([f, b]) => f === "primary" && b === "background");
          if (primaryBgPair) {
            const r = contrastRatio(candidateBg, set.background);
            if (r === null || r < primaryBgPair[2]) acceptBg = false;
          }
        }
        if (acceptBg && candidateBg) {
          changedKey = bgKey;
          changedAfter = candidateBg;
        } else {
          const candidateFg = solveAgainst(fg, [{ bg, min: threshold }]);
          if (candidateFg) {
            changedKey = fgKey;
            changedAfter = candidateFg;
          }
        }
      } else {
        // 同一前景令牌可能同时压在多个底色上：一次求出满足全部配对的解。
        const constraints: ColorConstraint[] = [];
        for (const [f, b, m] of pairs) {
          if (f !== fgKey) continue;
          if (!(b in set) || typeof set[b] !== "string" || !isColorToken(b)) continue;
          constraints.push({ bg: set[b] as string, min: thresholdOf(m) });
        }
        const candidateFg = solveAgainst(fg, constraints);
        if (candidateFg) {
          changedKey = fgKey;
          changedAfter = candidateFg;
        } else {
          const candidateBg = solveAgainst(bg, [{ bg: fg, min: threshold }]);
          if (candidateBg) {
            changedKey = bgKey;
            changedAfter = candidateBg;
          }
        }
      }

      if (!changedKey || !changedAfter || set[changedKey] === changedAfter) continue;
      const before = set[changedKey];
      set[changedKey] = changedAfter;
      const ratioAfter = contrastRatio(set[fgKey], set[bgKey]);
      repairs.push({
        scope,
        pair: fgKey + "/" + bgKey,
        before: String(before),
        after: changedAfter,
        ratioBefore: ratio,
        ratioAfter: ratioAfter ?? min,
      });
      changed = true;
    }
    if (!changed) break;
  }

  for (const [fgKey, bgKey, min] of pairs) {
    if (!(fgKey in set) || !(bgKey in set)) continue;
    const ratio = contrastRatio(set[fgKey], set[bgKey]);
    const label = scope + " " + fgKey + "/" + bgKey;
    if (ratio === null) {
      remaining.push(label + "（无法判定，未自动改色）");
    } else if (ratio < min) {
      if (
        typeof set[fgKey] !== "string" ||
        typeof set[bgKey] !== "string" ||
        !isColorToken(fgKey)
      ) {
        remaining.push(label + "=" + ratio.toFixed(2) + "（不是颜色令牌，未改）");
      } else {
        remaining.push(label + "=" + ratio.toFixed(2) + " < " + min + "（自动补光失败）");
      }
    }
  }
}

/** 遍历默认集 + 每个品牌集，逐对修。 */
export function repairThemeContrast(styles: ThemeStyles): ContrastRepairResult {
  const boundary = PRESET_CHECKS.boundary;
  const pairs = PRESET_CHECKS.pairs as [string, string, number][];
  const next: ThemeStyles = JSON.parse(JSON.stringify(styles));
  const repairs: ContrastRepair[] = [];
  const remaining: string[] = [];

  const scopes: { scope: string; get: () => TokenSet | undefined }[] = [
    { scope: "light", get: () => next.light as TokenSet | undefined },
    { scope: "dark", get: () => next.dark as TokenSet | undefined },
  ];

  for (const brandId of Object.keys(next.brands ?? {})) {
    scopes.push({
      scope: "brand:" + brandId + ":light",
      get: () => next.brands?.[brandId]?.light as TokenSet | undefined,
    });
    scopes.push({
      scope: "brand:" + brandId + ":dark",
      get: () => next.brands?.[brandId]?.dark as TokenSet | undefined,
    });
  }

  for (const { scope, get } of scopes) {
    const set = get();
    if (!set) continue;
    repairSet(scope, set, pairs, boundary, repairs, remaining);
  }

  return { styles: next, repairs, remaining };
}

/** 给 UI/日志用的一句话摘要；没有问题时返回 null。 */
export function describeContrastRepair(result: ContrastRepairResult): string | null {
  if (!result.repairs.length && !result.remaining.length) return null;
  const parts: string[] = [];
  if (result.repairs.length) {
    parts.push("自动修正 " + result.repairs.length + " 处对比度");
  }
  if (result.remaining.length) {
    parts.push("仍有 " + result.remaining.length + " 处需你确认：" + result.remaining.slice(0, 3).join("；"));
  }
  return parts.join("；");
}
