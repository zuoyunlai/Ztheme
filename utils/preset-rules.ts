/**
 * 预设的「用法规则」。
 *
 * 与 styles 分开存放，理由：styles 是 token（颜色/字体/圆角的具体值），
 * 会被写进 CSS 变量并进入 registry；rules 是**给人或 agent 看的约束**
 * （这套设计该怎么用、什么不能做），不该混进 token，也不该污染 cssVars。
 *
 * 覆盖策略：先写 3 套风格差异最大的样板，结构稳定后再铺满 42 套。
 * 没写的预设通过 /r/themes/<slug>/rules 返回 rules: null，不伪造。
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

export const PRESET_RULES: Record<string, PresetRuleEntry> = {
  "modern-minimal": {
    intent: "干净的中性底色 + 单一蓝主色，信息密度优先，装饰最少",
    radius: { control: "md", card: "lg", modal: "lg" },
    type: { headingWeight: "600", bodyWeight: "400", tracking: "normal" },
    elevation: [
      { level: 0, when: "页面底色与卡片同色时用边框分隔，不要加阴影" },
      { level: 1, when: "浮层、下拉、菜单" },
      { level: 2, when: "模态框" },
    ],
    rhythm: { baseUnit: 4, sectionGap: [24, 32] },
    forbidden: [
      "不要用第二个强调色：主色只有 primary 一个",
      "不要给正文加阴影或描边",
      "不要用大于 lg 的圆角",
    ],
  },
  "bold-tech": {
    intent: "高对比深色底 + 亮色强调，字重偏重，用于工具与开发者产品",
    radius: { control: "sm", card: "md", modal: "lg" },
    type: { headingWeight: "700", bodyWeight: "400", tracking: "tight" },
    elevation: [
      { level: 0, when: "深色底上靠明度差分层，默认不用阴影" },
      { level: 1, when: "可交互卡片悬停态" },
      { level: 2, when: "命令面板、模态框" },
    ],
    rhythm: { baseUnit: 4, sectionGap: [32, 48] },
    forbidden: [
      "深色底上不要用纯黑文字（对比度会塌）",
      "不要在同一个视图里混用两种圆角档位",
      "不要用细于 300 的字重做标题",
    ],
  },
  "vintage-paper": {
    intent: "暖米色纸张底 + 衬线标题，节奏松弛，适合内容与阅读类页面",
    radius: { control: "sm", card: "md", modal: "md" },
    type: { headingWeight: "700", bodyWeight: "400", tracking: "normal" },
    elevation: [
      { level: 0, when: "内容区块之间用留白与细分隔线" },
      { level: 1, when: "悬浮卡片，阴影要低透明度" },
      { level: 2, when: "模态框" },
    ],
    rhythm: { baseUnit: 8, sectionGap: [40, 64] },
    forbidden: [
      "不要用纯白背景（会破坏纸张感）",
      "不要在衬线标题旁用无衬线副标题抢层级",
      "不要用高饱和强调色，强调靠字重与留白",
    ],
  },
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

/**
 * 从令牌派生规则（覆盖 42 套的兜底）。
 *
 * 刻意不假装「手工打磨」：派生结果由三样可复核的事实决定——圆角数值、
 * 字体族、底色明度。返回值里 source 标 derived，调用方能分辨哪些是人工写的。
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

  const control = radiusRem <= 0.35 ? "sm" : radiusRem <= 0.5 ? "md" : "lg";
  const card = radiusRem <= 0.5 ? "md" : "lg";
  const modal = radiusRem >= 0.75 ? "xl" : "lg";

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
    radius: { control, card, modal },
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
