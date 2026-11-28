import { deriveRules, getPresetRules } from "@/utils/preset-rules";
import { defaultPresets } from "@/utils/theme-presets";
import { verifyTheme } from "@/utils/theme-verified";

/**
 * 轻量主题索引（批次 F）。
 *
 * 问题：给 agent 的第一条入口是 `/r/themes/registry.json`——294KB、约 9.2 万 token，
 * 只为挑一套主题就把上下文烧掉了。而 agent 真正要做的是「选一套 → 拉规则 → 改配色」。
 *
 * 所以这里只给挑主题需要的六个字段，不重复 cssVars（需要时才去 jsonUrl 拉单套）。
 * 每项约 100–140 字节，42 套合计 < 8KB（有测试盯着这个上限，涨上去会红）。
 */
export type ThemeIndexItem = {
  slug: string;
  label: string;
  /** 规则里的风格定位，截断到 60 字，够检索就行 */
  intent: string;
  /** 主色（light 模式），一眼分辨冷暖 */
  primary: string;
  /** 相对路径：客户端拿 base 拼即可，绝对值 42 套要多花 2.3KB */
  rulesUrl: string;
  /** 对比度 + 规则 + CJK 三项都通过（判定依据见 rulesUrl） */
  verified: boolean;
};

export type ThemeIndex = {
  $comment: string;
  base: string;
  count: number;
  items: ThemeIndexItem[];
};

const INTENT_MAX = 30;

function trimIntent(text: string, label: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  // 派生 intent 以「<label>：」开头，与 label 字段重复，去掉省体积
  const body = flat.startsWith(label + "：") ? flat.slice(label.length + 1) : flat;
  return body.length <= INTENT_MAX ? body : body.slice(0, INTENT_MAX - 1) + "…";
}

export function buildThemeIndex(origin: string, presets: Record<string, { label?: string; styles: never }> = defaultPresets as never): ThemeIndex {
  const base = origin.replace(/\/$/, "");
  const items: ThemeIndexItem[] = Object.keys(presets)
    .sort()
    .map((slug) => {
      const preset = presets[slug];
      const label = preset.label ?? slug;
      const { rules } = getPresetRules(slug, label, preset.styles);
      const light = ((preset.styles as unknown as { light?: Record<string, unknown> }).light ?? {}) as Record<string, unknown>;
      const primary = typeof light.primary === "string" ? light.primary : "";
      return {
        slug,
        label,
        intent: trimIntent(rules.intent || deriveRules(label, preset.styles).intent, label),
        primary,
        rulesUrl: "/r/themes/" + slug + "/rules",
        verified: verifyTheme(slug, label, preset.styles).ok,
      };
    });

  return {
    base,
    // jsonUrl 不重复给：就是 {base}/r/themes/{slug}，42 套要多花 1.2KB
    $comment:
      "Ztheme 轻量索引：单套 JSON = base + /r/themes/{slug}；规则与可判定断言见 rulesUrl；" +
      "完整索引（大）在 /r/themes/registry.json。",
    count: items.length,
    items,
  };
}
