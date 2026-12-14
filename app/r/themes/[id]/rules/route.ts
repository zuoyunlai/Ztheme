import { NextResponse } from "next/server";

import surfaceLadderJson from "@/data/surface-ladder.json";
import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import {
  PRESET_CHECKS,
  assertionsFor,
  deriveRules,
  evaluateAssertions,
  getPresetRules,
} from "@/utils/preset-rules";
import { ruleConstraints } from "@/utils/preset-constraints";
import { lifecycleOf, resolveSlug } from "@/utils/preset-lifecycle";
import { summarizeThemeContrastApca } from "@/utils/contrast-apca-config";
import { a11yForTheme } from "@/utils/a11y-baseline";
import { describeThemeSurfaces, type SurfaceLadderContract } from "@/utils/surface-ladder";
import { defaultPresets } from "@/utils/theme-presets";
import { verifyTheme } from "@/utils/theme-verified";
import { legacyJsonError } from "@/lib/error-response";

/** 面层关系契约（data/surface-ladder.json）与 check:surface 共用一份，不在这里另立阈值。 */
const SURFACE_LADDER = surfaceLadderJson as unknown as SurfaceLadderContract;

/**
 * GET /r/themes/<slug>/rules
 *
 * 返回这套主题的「用法规则」（见 utils/preset-rules.ts）与对比度检查契约（checks）。
 * - 内置预设：人工写的优先，其余从令牌派生——source 如实标注
 * - 用户/社区主题：一律从令牌派生（source: "derived"），不会再 404
 * - 未发布且不是本人 → 404（与主查询一致，不做存在性探测）
 *
 * checks 是对比度检查的唯一契约（data/preset-checks.json），CLI 直接拿它对
 * 用户项目做校验，不必把阈值抄进第二个地方。
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = resolveSlug(id.replace(/\.json$/, ""));
  const checks = PRESET_CHECKS;
  const lifecycle = lifecycleOf(slug);
  const preset = defaultPresets[slug];

  if (preset) {
    const { rules, source } = getPresetRules(slug, preset.label ?? slug, preset.styles);
    // 断言是规则层里「能被机器判」的那部分：agent 读到 assertions 就知道该守住什么，
    // 读到 assertionResults 就知道当前主题守住了没有（批次 D）
    const assertions = rules.assertions ?? assertionsFor(rules, preset.styles);
    const verification = verifyTheme(slug, preset.label ?? slug, preset.styles);
    return NextResponse.json(
      {
        slug,
        label: preset.label,
        rules,
        assertions,
        assertionResults: evaluateAssertions(assertions, preset.styles),
        // hard = 可复算的断言，advisory = 判不了的散文；两者都能被 agent 分辨
        constraints: ruleConstraints(rules, preset.styles),
        lifecycle,
        source,
        coverage: source === "curated" ? "curated" : "derived",
        // 第一道门：WCAG 对比度（checks 里的配对）
        checks,
        // 第二道门：WCAG 已放行但 APCA 不达标的配对（角色阈值见 checks.apca）
        apca: summarizeThemeContrastApca(preset.styles),
        // 第四道腿：真机审计（独立来源，不参与 verified；未跑过就如实说没跑）
        a11y: a11yForTheme(slug),
        // 面层关系：每模式的台阶、明度差与判定；内置预设带上已声明偏离及其理由
        surfaces: describeThemeSurfaces(preset.styles, SURFACE_LADDER, slug),
        // 第三道门：对比度 + 规则 + CJK 三项都过才 verified；依据随响应返回，不只给布尔
        cjk: verification.cjk,
        verified: verification,
      },
      { headers: { "cache-control": "public, max-age=3600" } }
    );
  }

  try {
    // 已发布 → 公开可读；未发布但属于当前用户 → 也允许（同 getViewableTheme 的语义）
    const theme = await getViewableTheme(slug);
    const rules = deriveRules(theme.name ?? slug, theme.styles);
    const assertions = rules.assertions ?? assertionsFor(rules, theme.styles);
    const verification = verifyTheme(slug, theme.name ?? slug, theme.styles);
    return NextResponse.json(
      {
        slug,
        label: theme.name,
        rules,
        assertions,
        assertionResults: evaluateAssertions(assertions, theme.styles),
        constraints: ruleConstraints(rules, theme.styles),
        lifecycle,
        source: "derived",
        coverage: "derived",
        checks,
        apca: summarizeThemeContrastApca(theme.styles),
        a11y: a11yForTheme(slug),
        // 用户主题没有声明可言：只给实测关系，不伪造 accepted/open
        surfaces: describeThemeSurfaces(theme.styles, SURFACE_LADDER),
        cjk: verification.cjk,
        verified: verification,
      },
      // 可能含私有主题的派生结果，不进共享缓存
      { headers: { "cache-control": "private, no-store" } }
    );
  } catch (error) {
    // 跨 bundle 时 instanceof 会失效，按 name 判定（与 /themes/[themeId] 一致）
    if (!isThemeNotFound(error)) throw error;
    return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
  }
}
