import presetChecksJson from "@/data/preset-checks.json";
import curatedRulesJson from "@/data/preset-rules.json";

/**
 * 预设的「用法规则」。
 *
 * 与 styles 分开存放，理由：styles 是 token（颜色/字体/圆角的具体值），
 * 会被写进 CSS 变量并进入 registry；rules 是**给人或 agent 看的约束**
 * （这套设计该怎么用、什么不能做），不该混进 token，也不该污染 cssVars。
 *
 * 两层结构：
 * - 人工规则放在 data/preset-rules.json（脚本也能读，便于 check:rules 校验）
 * - 其余预设由 deriveRules() 从令牌派生，source 字段如实标注
 */

export type PresetRuleEntry = {
  /** 一句话风格定位，供检索与 llms.txt 使用 */
  intent: string;
  /** 圆角语义：不是数值，而是「什么控件用哪一档」 */
  radius: { control: "sm" | "md" | "lg"; card: "md" | "lg"; modal: "md" | "lg" | "xl" };
  /** 字重与字距搭配 */
  type: { headingWeight: string; bodyWeight: string; tracking: "tight" | "normal" | "wide" };
  /** 阴影层级：哪一层用在什么表面 */
  elevation: { level: 0 | 1 | 2; when: string }[];
  /** 间距节奏：基础单位 + 常用段间距 */
  rhythm: { baseUnit: number; sectionGap: number[] };
  /**
   * 写给 agent 的建议（散文）。**不是硬约束**：判不了的话留在这里，但调用方必须如实标注
   * level: "advisory"；能判的进 assertions，别混。
   */
  advisory: string[];
  /** 可判定的断言；由 assertionsFor() 派生，人工规则可按需覆盖 */
  assertions?: RuleAssertion[];
};

export const PRESET_RULES = curatedRulesJson as Record<string, PresetRuleEntry>;

/**
 * 对比度检查的唯一真源（data/preset-checks.json）。
 *
 * 三个消费者共用一份：check-presets 门禁、/r/themes/[id]/rules 的 checks 字段、
 * CLI（拿它校验用户项目，不必把阈值抄进第 N 个地方）。
 */
export type ApcaRole = { id: string; weight?: number; sizePx?: number; mono?: boolean; minLc: number };

/** 契约分档：text / control 进 verified，nontext 只进 advisory（见 data/preset-checks.json 的 tiers）。 */
export type ContrastTier = "text" | "control" | "nontext";

/** 非文本档：`any` 是或逻辑——任一子项达标即算可识别（1.4.11 判的是「控件能否被识别」）。 */
export type AdvisoryPair = {
  id: string;
  tier?: ContrastTier;
  any: [foreground: string, background: string, min: number][];
  note?: string;
};

export const PRESET_CHECKS = presetChecksJson as unknown as {
  version?: number;
  boundary: number;
  pairs: [string, string, number][];
  tiers?: Record<ContrastTier, { min: number; verified: boolean; wcag?: string }>;
  pairTier?: Record<string, ContrastTier>;
  advisoryPairs?: AdvisoryPair[];
  apca?: {
    version?: string;
    minLc?: number;
    roles?: ApcaRole[];
    pairRoles?: Record<string, string>;
  };
};

/**
 * 某个配对属于哪一档：`pairTier` 显式覆盖优先，否则按阈值推断。
 *
 * 推断规则只服务「没写进 pairTier」的配对；真要改分档就改 JSON，别改这里。
 */
export function contrastTierOf(fg: string, bg: string, min: number): ContrastTier {
  const declared = PRESET_CHECKS.pairTier?.[fg + "/" + bg];
  if (declared) return declared;
  return min >= 4.5 ? "text" : "control";
}

/** 该档是否计入 verified；JSON 没写 tiers 时退回「非 nontext 即 verified」。 */
export function isVerifiedTier(tier: ContrastTier): boolean {
  return PRESET_CHECKS.tiers?.[tier]?.verified ?? tier !== "nontext";
}

/** 非文本档的配对表（只进 advisory，不进 verified）。 */
export const ADVISORY_PAIRS: AdvisoryPair[] = PRESET_CHECKS.advisoryPairs ?? [];

/** 正文级阈值（text 档）；提示词与面板自查都从这里取，避免第二处字面量。 */
export const CONTRAST_TEXT_MIN =
  PRESET_CHECKS.tiers?.text?.min ?? Math.max(...PRESET_CHECKS.pairs.map((pair) => pair[2]));

/** 控件级阈值（control 档）。 */
export const CONTRAST_UI_MIN =
  PRESET_CHECKS.tiers?.control?.min ?? Math.min(...PRESET_CHECKS.pairs.map((pair) => pair[2]));

type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> } | undefined;

const numberFromRem = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^([\d.]+)\s*rem$/);
  const raw = m?.[1];
  return raw ? parseFloat(raw) : null;
};

/** oklch 的 L 分量（0..1），拿不到返回 null。只用于判断底色明暗。 */
const lightnessOf = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const ok = value.match(/^oklch\(\s*([\d.]+)(%)?/i);
  if (ok) {
    const raw = ok[1];
    if (!raw) return null;
    return ok[2] ? parseFloat(raw) / 100 : parseFloat(raw);
  }
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const hexBody = hex[1];
    if (!hexBody) return null;
    const n = parseInt(hexBody, 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  }
  return null;
};

const SERIF_GENERIC = new Set(["serif", "ui-serif"]);
const SANS_GENERIC = new Set(["sans-serif", "ui-sans-serif", "system-ui"]);

/**
 * 字体栈声明的是无衬线还是衬线，按**通用族**判（与 CJK 判定同一口径）。
 * 不看令牌名：全衬线主题把 serif 栈放进 font-sans 是合法设计。
 */
function fontCategoryOf(stack: unknown): "sans" | "serif" | null {
  if (typeof stack !== "string" || !stack.trim()) return null;
  const families = stack
    .split(",")
    .map((family) => family.trim().replace(/^['"]|['"]$/g, "").toLowerCase())
    .filter(Boolean);
  if (families.some((family) => SERIF_GENERIC.has(family))) return "serif";
  if (families.some((family) => SANS_GENERIC.has(family))) return "sans";
  return null;
}

/** 圆角数值 → 三个档位。check:rules 与 deriveRules 共用同一套阈值。 */
export function radiusTiers(radiusRem: number) {
  return {
    control: radiusRem <= 0.35 ? "sm" : radiusRem <= 0.5 ? "md" : "lg",
    card: radiusRem <= 0.5 ? "md" : "lg",
    modal: radiusRem >= 0.75 ? "xl" : "lg",
  } as const;
}

/**
 * 从令牌派生规则（覆盖未人工编写的预设）。
 *
 * 刻意不假装「手工打磨」：派生结果由三样可复核的事实决定——圆角数值、
 * 字体族、底色明度。返回值里 source 标 derived，调用方能分辨。
 */
export function deriveRules(label: string, styles: StylesLike): PresetRuleEntry {
  const light = (styles?.light ?? {}) as Record<string, unknown>;
  const dark = (styles?.dark ?? {}) as Record<string, unknown>;
  const radiusRem = numberFromRem(light.radius) ?? numberFromRem(dark.radius) ?? 0.5;
  const hasSerif = typeof light["font-serif"] === "string" && String(light["font-serif"]).length > 0;
  const sans = String(light["font-sans"] ?? "");
  const isMono = /mono/i.test(sans);
  const lightBg = lightnessOf(light.background);
  const darkBg = lightnessOf(dark.background);
  const darkIsDark = darkBg !== null && darkBg < 0.45;

  return {
    intent:
      label +
      "：" +
      (hasSerif ? "衬线标题" : "无衬线标题") +
      "，圆角 " +
      radiusRem +
      "rem，" +
      (darkIsDark ? "深色模式为深底" : "深色模式偏中性") +
      (isMono ? "，等宽字族" : ""),
    radius: radiusTiers(radiusRem),
    type: {
      headingWeight: hasSerif ? "700" : "600",
      bodyWeight: "400",
      tracking: isMono ? "tight" : "normal",
    },
    elevation: [
      {
        level: 0,
        when: darkIsDark
          ? "深色底上优先用明度差与边框分层，默认不加阴影"
          : "浅底卡片用边框分隔，默认不加阴影",
      },
      { level: 1, when: "下拉、菜单、悬浮卡片" },
      { level: 2, when: "模态框、命令面板" },
    ],
    rhythm: { baseUnit: hasSerif ? 8 : 4, sectionGap: hasSerif ? [32, 48] : [24, 32] },
    advisory: [
      "不要引入第三个强调色：这套只有 primary 一个强调位",
      "不要在同一视图里混用两种圆角档位",
      "不要给正文加阴影或描边",
      ...(hasSerif ? ["衬线标题旁不要用同字重的无衬线抢层级"] : []),
      ...(darkIsDark ? ["深色底上不要用纯黑文字"] : []),
      ...(lightBg !== null && lightBg < 0.9 ? ["不要假设底色是纯白"] : []),
    ],
  };
}

export type PresetRulesResult = { rules: PresetRuleEntry; source: "curated" | "derived" };

/** 先取人工规则；没有就从令牌派生（并如实标注 source）。 */
export function getPresetRules(slug: string, label: string, styles: StylesLike): PresetRulesResult {
  const curated = PRESET_RULES[slug];
  if (curated) return { rules: curated, source: "curated" };
  return { rules: deriveRules(label, styles), source: "derived" };
}

/**
 * 可判定的规则断言（批次 D）。
 *
 * 规则层分化成两层，别再混：
 * - assertions：**能靠令牌直接判定**的硬约束，消费方是 check:rules 与 /rules 的 assertionResults
 * - advisory：判不了的散文（如「衬线标题旁不要用同字重」），只能以 level: "advisory" 交给 agent
 *
 * 把判不了的硬塞进断言，只会制造一批永远 unknown 的假门；
 * 把散文当硬约束返回，则是让 agent 无法分辨「必须」与「作者感想」。
 */
export type RuleAssertion =
  | { kind: "radius-tier"; token: "control" | "card" | "modal"; expect: "sm" | "md" | "lg" | "xl" }
  | { kind: "tracking"; expect: "tight" | "normal" | "wide" }
  | { kind: "dark-surface"; expect: "dark" | "neutral" }
  | { kind: "light-surface"; expect: "white-ish" | "tinted" }
  | { kind: "font-category"; token: "font-sans" | "font-serif"; expect: "sans" | "serif" };

export type RuleAssertionResult = {
  kind: RuleAssertion["kind"];
  /** 一句话描述要判什么，便于 agent 引用 */
  about: string;
  ok: boolean;
  detail: string;
};

/** 主题声明了哪个字距令牌（三者择一，缺省 normal）。 */
function declaredTracking(styles: StylesLike): "tight" | "normal" | "wide" {
  const light = (styles?.light ?? {}) as Record<string, unknown>;
  const dark = (styles?.dark ?? {}) as Record<string, unknown>;
  const keys = new Set([...Object.keys(light), ...Object.keys(dark)]);
  if (keys.has("tracking-tight")) return "tight";
  if (keys.has("tracking-wide")) return "wide";
  return "normal";
}

/** 从规则 + 令牌派生断言。同一份输入永远给同一份输出。 */
export function assertionsFor(rules: PresetRuleEntry, styles: StylesLike): RuleAssertion[] {
  // 人工规则若显式给了断言，以人工为准（派生只是兜底：42 套里 39 套没有人工规则）
  if (rules.assertions?.length) return rules.assertions;

  const light = (styles?.light ?? {}) as Record<string, unknown>;
  const dark = (styles?.dark ?? {}) as Record<string, unknown>;
  const radiusRem = numberFromRem(light.radius) ?? numberFromRem(dark.radius) ?? 0.5;
  const tiers = radiusTiers(radiusRem);
  const lightL = lightnessOf(light.background);
  const darkL = lightnessOf(dark.background);

  const assertions: RuleAssertion[] = [
    { kind: "radius-tier", token: "control", expect: tiers.control },
    { kind: "radius-tier", token: "card", expect: tiers.card },
    { kind: "radius-tier", token: "modal", expect: tiers.modal },
    // 用令牌实测值，而不是规则里那句散文——断言必须是「这主题实际成立的事实」
    { kind: "tracking", expect: declaredTracking(styles) },
  ];

  if (darkL !== null) {
    assertions.push({ kind: "dark-surface", expect: darkL < 0.45 ? "dark" : "neutral" });
  }
  if (lightL !== null) {
    assertions.push({ kind: "light-surface", expect: lightL < 0.9 ? "tinted" : "white-ish" });
  }

  return assertions;
}

/** 逐条判定；每条都给 ok（不产生 unknown，这是批次 D 的验收标准）。 */
export function evaluateAssertions(
  assertions: RuleAssertion[],
  styles: StylesLike
): RuleAssertionResult[] {
  const light = (styles?.light ?? {}) as Record<string, unknown>;
  const dark = (styles?.dark ?? {}) as Record<string, unknown>;
  // 有 2 套预设（pixel-hellfire / neo-brutalism）压根没声明 radius，实际生效的是
  // Tailwind 默认 0.5rem。断言判的是「生效值」，所以这里按 0.5 兜底并在 detail 里说明，
  // 而不是报「缺令牌」——那会让断言永远红，红久了的门就没人看了。
  const declaredRadius = numberFromRem(light.radius) ?? numberFromRem(dark.radius);
  const radiusRem = declaredRadius ?? 0.5;
  const tiers = radiusTiers(radiusRem);
  const lightL = lightnessOf(light.background);
  const darkL = lightnessOf(dark.background);
  const actualTracking = declaredTracking(styles);

  return assertions.map((a): RuleAssertionResult => {
    if (a.kind === "radius-tier") {
      const actual = tiers ? tiers[a.token] : null;
      return {
        kind: a.kind,
        about: a.token + " 圆角档位应为 " + a.expect,
        ok: actual === a.expect,
        detail:
          "实测 " + actual + "（" + String(radiusRem) + "rem" +
          (declaredRadius === null ? "，未声明、按默认值" : "") + "）",
      };
    }
    if (a.kind === "tracking") {
      return {
        kind: a.kind,
        about: "字距应为 " + a.expect,
        ok: actualTracking === a.expect,
        detail: "实测 " + actualTracking,
      };
    }
    if (a.kind === "font-category") {
      const stack = light[a.token] ?? dark[a.token];
      const actual = fontCategoryOf(stack);
      return {
        kind: a.kind,
        about: a.token + " 应为" + (a.expect === "serif" ? "衬线" : "无衬线") + "字族",
        ok: actual === a.expect,
        detail:
          actual === null
            ? "缺 " + a.token + " 或没有可辨认的通用族"
            : "实测 " + actual + "（" + String(stack) + "）",
      };
    }
    if (a.kind === "dark-surface") {
      const actual = darkL === null ? null : darkL < 0.45 ? "dark" : "neutral";
      return {
        kind: a.kind,
        about: "深色模式底色应为 " + a.expect,
        ok: actual === a.expect,
        detail: actual === null ? "缺 dark.background" : "实测 " + actual + "（L≈" + darkL!.toFixed(2) + "）",
      };
    }
    const actual = lightL === null ? null : lightL < 0.9 ? "tinted" : "white-ish";
    return {
      kind: a.kind,
      about: "浅色模式底色应为 " + a.expect,
      ok: actual === a.expect,
      detail: actual === null ? "缺 light.background" : "实测 " + actual + "（L≈" + lightL!.toFixed(2) + "）",
    };
  });
}
