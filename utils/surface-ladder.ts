/**
 * 面层关系判定（地表契约）。
 *
 * 为什么需要它：主题里的面层（background / card / popover）一直是三个**独立绝对值**，
 * 彼此之间没有任何关系约束。对比度门禁只查「文字压面」，一条都不查「面压面」，
 * 于是两类退化可以长期存在且无人发现：
 *   1. 倒置——卡片提亮了、浮层却比卡片更暗（深色主题里等于浮层沉到页面之下）；
 *   2. 台阶不可见——写成了两个不同的色值，明度差小到屏幕上看不出来。
 *
 * 这里刻意**只判定关系，不产出颜色**：值仍然以绝对色存在 theme-presets.ts，
 * 因为导出、审计、截图、DTCG 全都按字面颜色算（见 utils/color-input.ts 与 utils/dtcg-export.ts），
 * 把相对表达式写进值域会被静默丢弃。关系放在契约里，用门禁守住。
 *
 * 纯函数、无 IO：契约由调用方读进来，本文件只做计算。
 */

export type SurfaceMode = "light" | "dark";

/** 契约里的一条「已声明偏离」：某个预设的某个模式下的某一对台阶，刻意不满足默认关系。 */
export type SurfaceDeviation = {
  slug: string;
  mode: SurfaceMode;
  /** 台阶键，形如 `background:card` 或 `card:popover`。 */
  pair: string;
  /**
   * accepted＝设计意图，长期保留；open＝已确认的缺陷，待改数据。
   * 两者都不阻断默认门禁，但 open 会在报告里单列，避免「声明了就忘」。
   */
  status: "accepted" | "open";
  reason: string;
};

export type SurfaceLadderContract = {
  /** 明度差小于它就算「同一层」：oklab L 差 0.008 约等于肉眼刚可辨。 */
  tolerance: number;
  /** 面层链，按「由底到顶」排列。 */
  layers: string[];
  deviations?: SurfaceDeviation[];
};

export type SurfaceRule =
  "reversal" | "dark-sunken" | "invisible-step" | "stale-declaration" | "unparsable";

export type SurfaceFinding = {
  rule: SurfaceRule;
  /**
   * error＝未声明的关系破坏，阻断默认门禁；
   * warn＝已声明但仍待修（open），或台阶不可见、声明失效这类不阻断的提示；
   * info＝已声明且判定为设计意图（accepted），只作记录。
   */
  level: "error" | "warn" | "info";
  slug: string;
  mode: SurfaceMode | "-";
  pair: string;
  detail: string;
  /** 命中的声明（若有），供报告区分「刻意」与「未声明」。 */
  declared?: SurfaceDeviation;
};

export type SurfaceCheckResult = {
  findings: SurfaceFinding[];
  /** 实际参与判定的预设键数（去重后）。 */
  presets: number;
  /** 参与判定的模式组合数。 */
  cases: number;
};

type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> };
type PresetsLike = Record<string, { styles?: StylesLike }>;

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const OKLCH = /^oklch\(\s*([\d.]+)(%?)\s+/i;

/**
 * 取一个 CSS 颜色令牌的 oklab L（0..1）。认 hex 与 oklch 两种写法——
 * 42 套预设里就有一套的面层写成 `oklch(0.99 0 0)`，只认 hex 会把它悄悄漏掉。
 * 别的写法返回 null，由调用方记一条 unparsable，不假装判定过。
 */
export function oklabLightness(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();

  const oklch = raw.match(OKLCH);
  if (oklch) {
    const l = parseFloat(oklch[1]);
    if (!Number.isFinite(l)) return null;
    return oklch[2] === "%" ? l / 100 : l;
  }

  if (!HEX.test(raw)) return null;
  const hex = raw.slice(1);
  const full =
    hex.length <= 4
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  const n = parseInt(full.slice(0, 6), 16);
  const chan = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const [r, g, b] = chan;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

const fmt = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(3);
const keyOf = (slug: string, mode: SurfaceMode, pair: string) => slug + "/" + mode + "/" + pair;

/**
 * 逐预设 × 逐模式判定面层关系。
 *
 * 三条关系规则：
 *  - reversal：相邻两段台阶方向相反（且都超过容差）。这条最要命——
 *    在深色主题里它意味着浮层比卡片更暗，视觉上等于浮层沉到页面下面。
 *  - dark-sunken：深色模式下卡片比底色更暗。深色主题的抬升只能靠提亮，压暗即倒置。
 *  - invisible-step：两个色值不同，但明度差落在容差内，等于白写一个令牌。
 *
 * 声明按 `slug + mode + pair` 精确命中，并在第二遍统一套用：
 * 命中后 level 改由声明状态决定；声明了却没再命中，记 stale-declaration，
 * 避免「改好了但声明留着」把契约变成一张永远对的清单。
 */
export function evaluateSurfaceLadder(
  presets: PresetsLike,
  contract: SurfaceLadderContract
): SurfaceCheckResult {
  const tol = contract.tolerance;
  const layers = contract.layers;
  const raw: SurfaceFinding[] = [];
  let cases = 0;

  for (const [slug, preset] of Object.entries(presets)) {
    for (const mode of ["light", "dark"] as const) {
      const tokens = preset.styles?.[mode] as Record<string, unknown> | undefined;
      if (!tokens) continue;
      cases += 1;

      const values = layers.map((key) => tokens[key]);
      const levels = values.map((v) => oklabLightness(v));

      const missing = layers.filter((_, i) => levels[i] === null);
      if (missing.length) {
        raw.push({
          rule: "unparsable",
          level: "warn",
          slug,
          mode,
          pair: missing.join(":"),
          detail: "读不出明度：" + missing.map((k) => k + "=" + String(tokens[k])).join("，"),
        });
        continue;
      }

      for (let i = 1; i < layers.length; i++) {
        const pair = layers[i - 1] + ":" + layers[i];
        const prev = values[i - 1];
        const cur = values[i];
        const delta = (levels[i] as number) - (levels[i - 1] as number);
        const distinct = String(prev).trim().toLowerCase() !== String(cur).trim().toLowerCase();

        if (distinct && Math.abs(delta) <= tol) {
          raw.push({
            rule: "invisible-step",
            level: "warn",
            slug,
            mode,
            pair,
            detail:
              String(prev) +
              " 与 " +
              String(cur) +
              " 写了两个值，明度差只有 " +
              fmt(delta) +
              "，落在容差 " +
              tol +
              " 内，等于同一层",
          });
        }

        if (mode === "dark" && i === 1 && delta < -tol) {
          raw.push({
            rule: "dark-sunken",
            level: "error",
            slug,
            mode,
            pair,
            detail:
              "深色模式下 " +
              String(cur) +
              " 比底色 " +
              String(prev) +
              " 更暗（ΔL " +
              fmt(delta) +
              "）。深色主题的面层只能提亮，压暗就是把卡片沉到底下",
          });
        }

        if (i === 2) {
          const d1 = (levels[1] as number) - (levels[0] as number);
          const d2 = delta;
          // 「浮层回到页面平面」不算倒置：浮层与底色同值（或差在容差内）是边框/阴影分层的
          // 常见做法（shadcn 默认就是 popover == background）。倒置指的是浮层跑到**卡片另一侧**，
          // 而不是回到页面本身。
          const backToPage = Math.abs((levels[2] as number) - (levels[0] as number)) <= tol;
          if (
            !backToPage &&
            Math.abs(d1) > tol &&
            Math.abs(d2) > tol &&
            Math.sign(d1) !== Math.sign(d2)
          ) {
            raw.push({
              rule: "reversal",
              level: "error",
              slug,
              mode,
              pair,
              detail:
                "底色 → 卡片 " +
                fmt(d1) +
                "，卡片 → 浮层 " +
                fmt(d2) +
                "：两段台阶方向相反，" +
                String(values[2]) +
                " 跑到了卡片另一侧",
            });
          }
        }
      }
    }
  }

  const declarations = contract.deviations ?? [];
  const byKey = new Map(declarations.map((d) => [keyOf(d.slug, d.mode, d.pair), d]));
  const used = new Set<SurfaceDeviation>();

  for (const finding of raw) {
    if (finding.mode === "-") continue;
    const declared = byKey.get(keyOf(finding.slug, finding.mode, finding.pair));
    if (!declared) continue;
    used.add(declared);
    finding.declared = declared;
    finding.level = declared.status === "accepted" ? "info" : "warn";
  }

  const findings = [...raw];
  for (const d of declarations) {
    if (used.has(d)) continue;
    findings.push({
      rule: "stale-declaration",
      level: "warn",
      slug: d.slug,
      mode: d.mode,
      pair: d.pair,
      detail: "这条声明已经不对应任何偏离（" + d.status + "：" + d.reason + "），可以删掉",
      declared: d,
    });
  }

  return { findings, presets: Object.keys(presets).length, cases };
}

/** 归并计数。门禁与报告共用同一套口径，避免两边各算一遍。 */
export function summarize(findings: SurfaceFinding[]): {
  errors: SurfaceFinding[];
  warns: SurfaceFinding[];
  accepted: SurfaceFinding[];
  open: SurfaceFinding[];
  stale: SurfaceFinding[];
} {
  return {
    errors: findings.filter((f) => f.level === "error"),
    warns: findings.filter((f) => f.level === "warn" && f.rule !== "stale-declaration"),
    accepted: findings.filter(
      (f) => f.rule !== "stale-declaration" && f.declared?.status === "accepted"
    ),
    open: findings.filter((f) => f.rule !== "stale-declaration" && f.declared?.status === "open"),
    stale: findings.filter((f) => f.rule === "stale-declaration"),
  };
}
