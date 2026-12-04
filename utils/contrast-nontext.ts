/**
 * 非文本对比（WCAG 1.4.11）——**只进 advisory，不进 verified**。
 *
 * 为什么要单独一层：1.4.11 判的是「控件能否被识别」，不是「每根发丝线都得 3:1」。
 * 所以这里用 `any` 或逻辑：输入框有 3:1 的填充，或 3:1 的边框，二者其一即可。
 * 拿它当硬门会把「卡片与背景同色」的现代主题全部判死（实测 79/84 命中）。
 *
 * 数学仍然只有一份：配对与比值都委托 utils/contrast-check.ts，本文件不重算亮度。
 */
import { contrastRatio, unknownReason, type StylesLike } from "./contrast-check";
import { ADVISORY_PAIRS, type AdvisoryPair } from "./preset-rules";

export type AdvisoryOutcome = "pass" | "fail" | "skip" | "unknown";

export type AdvisoryItem = {
  /** light / dark / brand:<id>:light / brand:<id>:dark */
  scope: string;
  id: string;
  outcome: AdvisoryOutcome;
  /** 最好的一次实测比值；全判不了时为 null */
  ratio: number | null;
  min: number;
  /** 人话：哪条子项过了 / 为什么判不了 */
  detail: string;
};

type TokenSet = Record<string, unknown>;

const scopesOf = (styles: StylesLike): [string, TokenSet][] => {
  const out: [string, TokenSet][] = [
    ["light", (styles?.light ?? {}) as TokenSet],
    ["dark", (styles?.dark ?? {}) as TokenSet],
  ];
  for (const [brandId, brand] of Object.entries(styles?.brands ?? {})) {
    if (!brand) continue;
    out.push([`brand:${brandId} light`, (brand.light ?? {}) as TokenSet]);
    out.push([`brand:${brandId} dark`, (brand.dark ?? {}) as TokenSet]);
  }
  return out;
};

/** 单条 advisory 配对在某一份令牌集上的判定。导出是为了让测试能逐条构造。 */
export function evaluateAdvisoryPair(
  scope: string,
  vars: TokenSet,
  pair: AdvisoryPair
): AdvisoryItem {
  const declared = pair.any.filter(([fg, bg]) => fg in vars || bg in vars);
  const min = Math.min(...pair.any.map(([, , m]) => m));

  if (!declared.length) {
    return { scope, id: pair.id, outcome: "skip", ratio: null, min, detail: "该配对在本档未声明" };
  }

  const measured = declared.map(([fg, bg, m]) => ({
    fg,
    bg,
    min: m,
    ratio: contrastRatio(vars[fg], vars[bg]),
  }));

  const passed = measured.find((m) => m.ratio !== null && m.ratio >= m.min);
  if (passed) {
    return {
      scope,
      id: pair.id,
      outcome: "pass",
      ratio: passed.ratio,
      min: passed.min,
      detail: passed.fg + "/" + passed.bg + "=" + (passed.ratio as number).toFixed(2) + " ≥ " + passed.min,
    };
  }

  const judged = measured.filter((m) => m.ratio !== null) as { fg: string; bg: string; min: number; ratio: number }[];
  if (!judged.length) {
    const why = Array.from(
      new Set(
        declared.flatMap(([fg, bg]) => [unknownReason(vars[fg]), unknownReason(vars[bg])]).filter(
          (r) => r !== "无法解析的颜色"
        )
      )
    );
    return {
      scope,
      id: pair.id,
      outcome: "unknown",
      ratio: null,
      min,
      detail: why.length ? why.join("、") : "无法解析的颜色",
    };
  }

  const best = judged.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  return {
    scope,
    id: pair.id,
    outcome: "fail",
    ratio: best.ratio,
    min: best.min,
    detail: best.fg + "/" + best.bg + "=" + best.ratio.toFixed(2) + " < " + best.min,
  };
}

/** 遍历默认集与每一套品牌集，按契约里的 advisoryPairs 逐条判。 */
export function evaluateThemeAdvisory(styles: StylesLike, pairs: AdvisoryPair[] = ADVISORY_PAIRS): AdvisoryItem[] {
  const out: AdvisoryItem[] = [];
  for (const [scope, vars] of scopesOf(styles)) {
    if (!Object.keys(vars).length) continue;
    for (const pair of pairs) out.push(evaluateAdvisoryPair(scope, vars, pair));
  }
  return out;
}

/** 只留需要看的：fail + unknown（pass / skip 不占篇幅）。 */
export function advisoryProblems(items: AdvisoryItem[]): AdvisoryItem[] {
  return items.filter((item) => item.outcome === "fail" || item.outcome === "unknown");
}
