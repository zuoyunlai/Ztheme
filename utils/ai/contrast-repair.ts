import { converter, formatCss, wcagLuminance } from "culori";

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

const oklch = converter("oklch");

/**
 * 这些底色同时是「按钮面」：白字压上去时，优先把底色推深/推浅，
 * 而不是把白字改灰。否则同一个 primary 还会被 `primary/background` 反向修回去，
 * 两对互相抵消。
 */
const PREFER_BACKGROUND = new Set(["primary", "secondary", "destructive", "sidebar-primary", "sidebar-accent"]);

function clamp(x: number, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, x));
}

/**
 * 沿 OKLCH 的 L 轴推前景色，直到与底色的对比度过阈值；推不动返回 null。
 *
 * 用 OKLCH 而不是 HSL：HSL 的 l 在不同色相下感知亮度差很大，
 * 「把 l 调 20%」在白/黄上几乎看不出、在蓝上直接跳档。
 */
function pushForeground(fg: string, bg: string, min: number): string | null {
  const fgOklch = oklch(fg);
  if (!fgOklch || fgOklch.l === undefined) return null;
  const bgLum = wcagLuminance(bg);
  if (typeof bgLum !== "number" || Number.isNaN(bgLum)) return null;

  // 底暗 → 前景提亮；底亮 → 前景压暗
  const dir = bgLum < 0.5 ? 1 : -1;
  const startL = fgOklch.l;
  for (let step = 0.02; step <= 0.6 + 1e-9; step += 0.02) {
    const l = clamp(startL + dir * step);
    const candidate = formatCss({ ...fgOklch, l, mode: "oklch" });
    if (!candidate) continue;
    const ratio = contrastRatio(candidate, bg);
    if (ratio !== null && ratio >= min) return candidate;
    if (l === 0 || l === 1) {
      // 顶到头还不行：再往反方向试一次（底色本身贴边时会出现）
      const back = clamp(startL - dir * step);
      const other = formatCss({ ...fgOklch, l: back, mode: "oklch" });
      if (other) {
        const r2 = contrastRatio(other, bg);
        if (r2 !== null && r2 >= min) return other;
      }
    }
  }
  return null;
}

/** 遍历默认集 + 每个品牌集，逐对修。 */
export function repairThemeContrast(styles: ThemeStyles): ContrastRepairResult {
  const boundary = PRESET_CHECKS.boundary;
  const pairs = PRESET_CHECKS.pairs;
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
    for (const [fgKey, bgKey, min] of pairs) {
      // 任一侧没声明就跳过：没有颜色可修，也不该报成「修不动」。
      // （判定侧把「只声明一半」记 unknown 是对的，但修复侧无从下手。）
      if (!(fgKey in set) || !(bgKey in set)) continue;
      const fg = set[fgKey];
      const bg = set[bgKey];
      const ratio = contrastRatio(fg, bg);
      const label = scope + " " + fgKey + "/" + bgKey;

      if (ratio === null) {
        remaining.push(label + "（无法判定，未自动改色）");
        continue;
      }
      if (ratio >= min) continue;

      if (typeof fg !== "string" || typeof bg !== "string" || !isColorToken(fgKey)) {
        remaining.push(label + "=" + ratio.toFixed(2) + "（不是颜色令牌，未改）");
        continue;
      }

      const threshold = Math.max(min, boundary + 0.01);
      // 按钮面优先改底色（白字压浅底时把底色推深），文本面优先改前景。
      // 这样 `primary-foreground/primary` 与 `primary/background` 不会互相抵消。
      const preferBg = PREFER_BACKGROUND.has(bgKey);
      let changedKey = preferBg ? bgKey : fgKey;
      let changedBefore = preferBg ? bg : fg;
      let changedAfter = preferBg
        ? pushForeground(bg, fg, threshold)
        : pushForeground(fg, bg, threshold);

      if (!changedAfter) {
        const otherKey = preferBg ? fgKey : bgKey;
        const otherBefore = preferBg ? fg : bg;
        if (isColorToken(otherKey)) {
          changedKey = otherKey;
          changedBefore = otherBefore;
          changedAfter =
            otherKey === fgKey
              ? pushForeground(fg, bg, threshold)
              : pushForeground(bg, fg, threshold);
        }
      }

      if (!changedAfter) {
        remaining.push(label + "=" + ratio.toFixed(2) + " < " + min + "（自动补光失败）");
        continue;
      }
      const after =
        changedKey === fgKey
          ? contrastRatio(changedAfter, bg)
          : contrastRatio(fg, changedAfter);
      set[changedKey] = changedAfter;
      repairs.push({
        scope,
        pair: fgKey + "/" + bgKey,
        before: changedBefore,
        after: changedAfter,
        ratioBefore: ratio,
        ratioAfter: after ?? min,
      });
    }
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
