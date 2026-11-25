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

export function getPresetRules(slug: string): PresetRuleEntry | undefined {
  return PRESET_RULES[slug];
}
