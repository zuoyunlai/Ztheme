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
  /** 硬性禁令：写给 agent 的「不要这样做」 */
  forbidden: string[];
};

export const PRESET_RULES = curatedRulesJson as Record<string, PresetRuleEntry>;

/**
 * 对比度检查的唯一真源（data/preset-checks.json）。
 *
 * 三个消费者共用一份：check-presets 门禁、/r/themes/[id]/rules 的 checks 字段、
 * CLI（拿它校验用户项目，不必把阈值抄进第 N 个地方）。
 */
export type ApcaRole = { id: string; weight?: number; sizePx?: number; mono?: boolean; minLc: number };

export const PRESET_CHECKS = presetChecksJson as unknown as {
  boundary: number;
  pairs: [string, string, number][];
  apca?: {
    version?: string;
    minLc?: number;
    roles?: ApcaRole[];
    pairRoles?: Record<string, string>;
  };
};

type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> } | undefined;

const numberFromRem = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^([\d.]+)\s*rem$/);
  return m ? parseFloat(m[1]) : null;
};

/** oklch 的 L 分量（0..1），拿不到返回 null。只用于判断底色明暗。 */
const lightnessOf = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const ok = value.match(/^oklch\(\s*([\d.]+)%?/i);
  if (ok) return ok[1].endsWith("%") ? parseFloat(ok[1]) / 100 : parseFloat(ok[1]);
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  }
  return null;
};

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
    forbidden: [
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
