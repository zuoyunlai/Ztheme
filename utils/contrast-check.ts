/**
 * 主题对比度评估（**全站唯一实现**）。
 *
 * 历史包袱：这套判定曾经散在四处 —— 门禁脚本 `scripts/check-presets.mjs`、本文件、
 * 编辑器面板 `utils/contrast-checker.ts`、CLI `cli/ztheme.mjs`。四份实现各认一部分颜色格式
 * （CLI 不认 rgb、本文件不认 hsl、面板用 culori 全认），同一份配色在不同入口给出不同结论，
 * 而且解析不了就静默跳过、报"全部达标"。这比不检查更危险。
 *
 * 现在规矩只有三条：
 *   1. 颜色解析只在这里做一次，颜色格式交给 culori（hex / rgb / hsl / oklch / 命名色）；
 *   2. **解析不了必须出现在 unknown 里**，不许静默跳过；`color-mix()` 与半透明色一律算 unknown
 *      （前者 culori 不支持；后者没有底色就算不出真实对比度）；
 *   3. 遍历范围包含品牌集 `styles.brands`，报告项前缀品牌名，别让多品牌成为盲区。
 *
 * 阈值与配对仍由调用方传入（真源 `data/preset-checks.json` → `PRESET_CHECKS`），
 * 本文件不持有第二份阈值。
 */
import * as culori from "culori";

import { PRESET_CHECKS, contrastTierOf, type ContrastTier } from "./preset-rules";

export type ContrastPair = [foreground: string, background: string, min: number];

export type ContrastBucket = {
  /** 低于边界（默认 2.6）：真读不清，值得修 */
  fails: string[];
  /** 边界到阈值之间：肉眼基本看不出，仅提示 */
  warns: string[];
  /** 无法判定的配对（缺值 / 不支持的颜色写法 / 半透明）：既不算通过也不算失败 */
  unknown: string[];
};

export type ContrastReport = ContrastBucket;

/** 分档明细：只有 text / control 两档进契约；nontext 走 advisoryPairs。 */
export type ContrastTierBuckets = Record<"text" | "control", ContrastBucket>;

export type ContrastOutcome = "pass" | "warn" | "fail" | "unknown" | "skip";

/**
 * 结构化的单条配对结果。只给审计页这类需要逐行展示的消费者；
 * 三个桶仍是 CLI / 发布提示 / `/r/check` 的对外契约，格式不得变。
 */
export type ContrastItem = {
  /** light / dark / brand:<id>:light / brand:<id>:dark */
  scope: string;
  fg: string;
  bg: string;
  ratio: number | null;
  min: number;
  boundary: number;
  /** text / control：该配对属于契约的哪一档 */
  tier: ContrastTier;
  outcome: ContrastOutcome;
  /** 台账标记：只在审计页装配时写入，判定本身不看它 */
  deviation?: "accepted" | "expired";
  reason?: string;
};

type TokenSet = Record<string, unknown>;

export type StylesLike = {
  light?: TokenSet;
  dark?: TokenSet;
  brands?: Record<string, { light?: TokenSet; dark?: TokenSet } | undefined>;
} | undefined;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * 任意颜色 → WCAG 相对亮度。
 *
 * 返回 null 表示**无法判定**：调用方必须把它记进 unknown，而不是当成 0 或跳过。
 * 半透明（alpha < 1）与 `transparent` 也算无法判定 —— 没有底色时真实对比度不存在，
 * 把它们当纯黑会把判定结果算成"更差"或"更好"，都是假的。
 */
export function luminance(input: unknown): number | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw) return null;
  if (raw.toLowerCase() === "transparent") return null;

  let parsed: culori.Color | undefined;
  try {
    parsed = culori.parse(raw);
  } catch {
    parsed = undefined;
  }
  if (!parsed) return null;

  // 半透明色需要底色才能算，单独判定没有意义
  const alpha = (parsed as { alpha?: number }).alpha;
  if (typeof alpha === "number" && alpha < 1) return null;

  try {
    const lum = culori.wcagLuminance(parsed);
    if (typeof lum !== "number" || Number.isNaN(lum)) return null;
    return clamp01(lum);
  } catch {
    return null;
  }
}

/** 给 unknown 项写人话原因：调用方拿它给用户/agent 解释「为什么没验」。 */
export function unknownReason(input: unknown): string {
  if (input === undefined || input === null) return "缺值";
  if (typeof input !== "string") return "不是字符串";
  const s = input.trim();
  if (!s) return "空值";
  if (s.toLowerCase() === "transparent") return "transparent 没有底色";
  if (/^color-mix\(/i.test(s)) return "color-mix 暂不支持解析";
  const parsed = (() => {
    try {
      return culori.parse(s);
    } catch {
      return undefined;
    }
  })();
  if (parsed && typeof (parsed as { alpha?: number }).alpha === "number" && (parsed as { alpha?: number }).alpha! < 1) {
    return "半透明色需要底色";
  }
  return "无法解析的颜色";
}

export function contrastRatio(fg: unknown, bg: unknown): number | null {
  const a = luminance(fg);
  const b = luminance(bg);
  if (a === null || b === null) return null;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** 遍历「一组令牌」的配对，把结果按 scope 前缀写进三个桶，同时记录结构化明细。 */
function evaluateSets(
  scope: string,
  vars: TokenSet,
  pairs: ContrastPair[],
  boundary: number,
  buckets: ContrastBucket,
  tierBuckets: ContrastTierBuckets,
  items: ContrastItem[]
) {
  for (const [fg, bg, min] of pairs) {
    const tier = contrastTierOf(fg, bg, min);
    const tierBucket = tier === "control" ? tierBuckets.control : tierBuckets.text;
    // 这一档根本没声明这对令牌（例如品牌只覆盖了 light）：整档跳过，不算「无法判定」。
    // 只有「声明了一半」才是真正判定不了，进 unknown。
    if (!(fg in vars) && !(bg in vars)) {
      items.push({ scope, fg, bg, ratio: null, min, boundary, tier, outcome: "skip", reason: "该配对在本档未声明" });
      continue;
    }
    const ratio = contrastRatio(vars[fg], vars[bg]);
    if (ratio === null) {
      const reasons = [unknownReason(vars[fg]), unknownReason(vars[bg])].filter(
        (r) => r !== "无法解析的颜色"
      );
      const why = Array.from(new Set(reasons.length ? reasons : ["无法解析的颜色"])).join("、");
      const label = `${scope} ${fg}/${bg}（${why}）`;
      buckets.unknown.push(label);
      tierBucket.unknown.push(label);
      items.push({ scope, fg, bg, ratio: null, min, boundary, tier, outcome: "unknown", reason: why });
      continue;
    }
    const label = `${scope} ${fg}/${bg}=${ratio.toFixed(2)}`;
    if (min >= 4.5 && ratio < min) {
      const line = `${label} < ${min}（正文级）`;
      buckets.fails.push(line);
      tierBucket.fails.push(line);
      items.push({ scope, fg, bg, ratio, min, boundary, tier, outcome: "fail", reason: `低于正文级阈值 ${min}` });
    } else if (ratio < min) {
      if (ratio < boundary) {
        const line = `${label} < ${boundary}`;
        buckets.fails.push(line);
        tierBucket.fails.push(line);
        items.push({ scope, fg, bg, ratio, min, boundary, tier, outcome: "fail", reason: `低于边界 ${boundary}` });
      } else {
        const line = `${label}（${boundary}–${min} 边界）`;
        buckets.warns.push(line);
        tierBucket.warns.push(line);
        items.push({ scope, fg, bg, ratio, min, boundary, tier, outcome: "warn", reason: `处于 ${boundary}–${min} 边界` });
      }
    } else {
      items.push({ scope, fg, bg, ratio, min, boundary, tier, outcome: "pass" });
    }
  }
}

/**
 * 按给定配对跑一遍，分「建议修 / 边界 / 无法判定」三档。
 *
 * 范围：默认集 light+dark，**外加每一套品牌集**（`styles.brands.<id>.light/dark`）。
 * 品牌只覆盖颜色，所以配对与阈值与默认集完全相同，不需要第二套规则。
 */
export function evaluateThemeContrast(
  styles: StylesLike,
  pairs: ContrastPair[],
  boundary = 2.6
): ContrastReport {
  return evaluateThemeContrastDetailed(styles, pairs, boundary).report;
}

/**
 * 与 evaluateThemeContrast 同一次遍历，额外返回逐条结构化明细与分档桶。
 *
 * 审计页需要「哪一对、比值多少、阈值多少」；三个桶的字符串是既有对外契约，
 * 不能为了明细去改格式，所以在这里把三者一起产出。
 */
export function evaluateThemeContrastDetailed(
  styles: StylesLike,
  pairs: ContrastPair[],
  boundary = 2.6
): { report: ContrastReport; items: ContrastItem[]; byTier: ContrastTierBuckets } {
  const buckets: ContrastBucket = { fails: [], warns: [], unknown: [] };
  const byTier: ContrastTierBuckets = {
    text: { fails: [], warns: [], unknown: [] },
    control: { fails: [], warns: [], unknown: [] },
  };
  const items: ContrastItem[] = [];

  evaluateSets("light", styles?.light ?? {}, pairs, boundary, buckets, byTier, items);
  evaluateSets("dark", styles?.dark ?? {}, pairs, boundary, buckets, byTier, items);

  for (const [brandId, brand] of Object.entries(styles?.brands ?? {})) {
    if (!brand) continue;
    evaluateSets(`brand:${brandId} light`, brand.light ?? {}, pairs, boundary, buckets, byTier, items);
    evaluateSets(`brand:${brandId} dark`, brand.dark ?? {}, pairs, boundary, buckets, byTier, items);
  }

  return { report: buckets, items, byTier };
}

/**
 * 按站点契约（`data/preset-checks.json`）跑一遍对比度。
 *
 * 保存时提示、发布时提示、规则接口、CLI 的 `/r/check` 都走这里，
 * 保证同一份配色在任何入口得到同一个结论。
 */
export type ThemeContrastSummary = ContrastReport & {
  /** light/dark 各自「非 skip」的配对数：0 表示这一档根本没验，不能当成通过 */
  judged: { light: number; dark: number };
};

/** 已生成明细时直接复用 judged，避免为验证结论再跑一遍配对。 */
export function judgedFromContrastItems(items: ContrastItem[]): ThemeContrastSummary["judged"] {
  const judged = { light: 0, dark: 0 };
  for (const item of items) {
    if (item.outcome === "skip") continue;
    if (item.scope === "light") judged.light += 1;
    if (item.scope === "dark") judged.dark += 1;
  }
  return judged;
}

export function summarizeThemeContrast(styles: StylesLike): ThemeContrastSummary {
  const { report, items } = evaluateThemeContrastDetailed(
    styles,
    PRESET_CHECKS.pairs,
    PRESET_CHECKS.boundary
  );
  return { ...report, judged: judgedFromContrastItems(items) };
}
