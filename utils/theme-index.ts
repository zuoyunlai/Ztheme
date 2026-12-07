import licenseLedger from "@/data/preset-licenses.json";
import { presetDisplayName } from "@/utils/preset-names";
import { deriveRules, getPresetRules } from "@/utils/preset-rules";
import { defaultPresets } from "@/utils/theme-presets";
import { verifyTheme } from "@/utils/theme-verified";

/**
 * 轻量主题索引（批次 F）。
 *
 * 问题：给 agent 的第一条入口是 `/r/themes/registry.json`——294KB、约 9.2 万 token，
 * 只为挑一套主题就把上下文烧掉了。而 agent 真正要做的是「选一套 → 拉规则 → 改配色」。
 *
 * 所以这里只给挑主题需要的几个字段，不重复 cssVars（需要时才去 {base}/r/themes/{slug} 拉单套），
 * 也不重复可由 slug 推导的 URL。每项约 90–120 字节，42 套合计约 6.4KB
 * （上限 8KB，有测试盯着，涨上去会红）。
 */
export type ThemeIndexItem = {
  slug: string;
  /** 展示主名（中文）；英文原名不再重复进索引——slug 与单主题 JSON 里都有，省体积 */
  label: string;
  /** 规则里的风格定位，截断到 60 字，够检索就行 */
  intent: string;
  /** 主色（light 模式），一眼分辨冷暖 */
  primary: string;
  /**
   * 语义层对外契约的三态结论（V2）。
   * verified / failing / unverified，与 /r/themes/{slug}/verified.json 的 badgeState 同源
   * （unverified = 没有 known 失败但有判不了的配对，不能算通过——假绿防线）。
   * 完整结论在 {base}/r/themes/{slug}/verified.json。
   */
  verified: "verified" | "failing" | "unverified";
  /**
   * 许可（SPDX / unknown / nonfree，与内置台账同源）。
   *
   * 为什么放进索引：挑主题的人有权先知道「这套能不能拿去做商用产品」，
   * 而不是下回来才在主题页发现是 unknown。
   */
  license: string;
};

/** 台账 → slug 索引；缺条目按 unknown 处理（check:licenses 会拦住真正缺条目的情况）。 */
const LICENSE_BY_SLUG: Record<string, string> = Object.fromEntries(
  Object.entries(
    (licenseLedger as { items?: Record<string, { license?: string }> }).items ?? {}
  ).map(([slug, entry]) => [slug, entry.license ?? "unknown"])
);

/** 与 theme-audit 的 badgeStateOf 同语义；索引只引结论不引整个 audit 管道。 */
function badgeStateOfReport(report: { ok: boolean; contrast: { fails: string[]; unknown: string[] }; rules: { failed: string[] }; cjk: { ok: boolean } }): "verified" | "failing" | "unverified" {
  if (report.ok) return "verified";
  const failures =
    report.contrast.fails.length +
    report.rules.failed.length +
    (report.cjk.ok ? 0 : 1);
  if (failures > 0) return "failing";
  return report.contrast.unknown.length > 0 ? "unverified" : "failing";
}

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
    .flatMap((slug) => {
      const preset = presets[slug];
      if (!preset) return [];
      const label = preset.label ?? slug;
      const { rules } = getPresetRules(slug, label, preset.styles);
      const light = ((preset.styles as unknown as { light?: Record<string, unknown> }).light ?? {}) as Record<string, unknown>;
      const primary = typeof light.primary === "string" ? light.primary : "";
      return [
        {
          slug,
          label: presetDisplayName(slug, label),
          intent: trimIntent(rules.intent || deriveRules(label, preset.styles).intent, label),
          primary,
          verified: badgeStateOfReport(verifyTheme(slug, label, preset.styles)),
          license: LICENSE_BY_SLUG[slug] ?? "unknown",
        },
      ];
    });

  return {
    base,
    // jsonUrl 与 rulesUrl 都不重复给：分别是 {base}/r/themes/{slug} 与 .../rules
    $comment:
      "Ztheme 轻量索引：单套 JSON = base + /r/themes/{slug}；规则与可判定断言 = 单套 JSON 路径 + /rules；" +
      "完整索引（大）在 /r/themes/registry.json。",
    count: items.length,
    items,
  };
}
