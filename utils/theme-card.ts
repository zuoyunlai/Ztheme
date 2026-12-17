import { ruleConstraints } from "@/utils/preset-constraints";
import { assertionsFor, deriveRules, getPresetRules } from "@/utils/preset-rules";
import { lifecycleOf } from "@/utils/preset-lifecycle";
import type { ColorTokenKey } from "@/utils/token-kinds";

/** 只读需要的两种模式；不认识 brands 等扩展字段，也不该认识 */
export type CardStyles = { light?: Record<string, unknown>; dark?: Record<string, unknown> };

/**
 * 主题规格卡（切片 H）。
 *
 * 动机：/r/themes/registry.json 是 294KB，/r/themes 索引只有六个字段，
 * 而「这套主题该怎么用、什么不能做」散在 /rules 里。这里合成一页 Markdown，
 * agent 一次请求就能拿到可执行规格。
 *
 * 抽成纯函数放在 utils 里，是为了能被单测真正验证（路由层只做取数与缓存头）。
 */

export type ThemeCardInput = {
  slug: string;
  label?: string;
  /** 来源描述，写进页脚，便于 agent 判断可信度 */
  origin: string;
  styles: CardStyles;
  source: "curated" | "derived";
};

/** 规格卡只展示关键令牌；用 ColorTokenKey 约束，颜色令牌改名/删除时这里会编译失败。 */
const CARD_COLOR_KEYS: readonly ColorTokenKey[] = [
  "background",
  "foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "accent",
  "muted-foreground",
  "border",
];

const KEYS = [...CARD_COLOR_KEYS, "radius"] as const;

export function renderThemeCard(input: ThemeCardInput): string {
  const { slug, label, origin, styles, source } = input;
  const rules = source === "curated" ? getPresetRules(slug, label ?? slug, styles).rules : deriveRules(label ?? slug, styles);
  const assertions = rules.assertions ?? assertionsFor(rules, styles);
  const constraints = ruleConstraints(rules, styles);
  const life = lifecycleOf(slug);
  const light = (styles.light ?? {}) as Record<string, unknown>;
  const dark = (styles.dark ?? {}) as Record<string, unknown>;

  const lines: string[] = [];
  lines.push("# " + (label ?? slug) + "（" + slug + "）", "");
  lines.push(rules.intent, "");
  if (life.status === "deprecated") {
    lines.push("> 已弃用" + (life.replacedBy ? "，替代者：" + life.replacedBy : life.reason ? "：" + life.reason : ""), "");
  }

  lines.push("## 令牌", "", "| 令牌 | light | dark |", "|---|---|---|");
  for (const key of KEYS) {
    const l = light[key];
    const d = dark[key];
    if (l === undefined && d === undefined) continue;
    lines.push("| " + key + " | " + String(l ?? "") + " | " + String(d ?? "") + " |");
  }

  lines.push("", "## 硬约束（脚本可复算）", "");
  for (const c of constraints.filter((x) => x.level === "hard")) lines.push("- " + c.text);
  lines.push("", "## 建议（不是硬约束）", "");
  for (const c of constraints.filter((x) => x.level === "advisory")) lines.push("- " + c.text);

  lines.push("", "## 圆角与节奏", "");
  lines.push("- 控件 " + rules.radius.control + " / 卡片 " + rules.radius.card + " / 模态 " + rules.radius.modal);
  lines.push("- 标题 " + rules.type.headingWeight + " / 正文 " + rules.type.bodyWeight + " / 字距 " + rules.type.tracking);
  lines.push("- 基础间距 " + rules.rhythm.baseUnit + "px，段落间距 " + rules.rhythm.sectionGap.join("/") + "px");

  lines.push("", "## 用法", "", "```css", ":root {", "  /* " + rules.intent + " */", "}", ".dark {", "}", "```");
  lines.push("", "来源：" + origin + "（规则 " + source + "，断言 " + assertions.length + " 条）", "");
  return lines.join("\n");
}
