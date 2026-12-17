import { NextResponse } from "next/server";

import surfaceLadderJson from "@/data/surface-ladder.json";
import { isThemeNotFound } from "@/lib/error-identity";
import { themeCacheHeaders } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { ruleConstraints } from "@/utils/preset-constraints";
import { lifecycleOf } from "@/utils/preset-lifecycle";
import { summarizeThemeContrastApca } from "@/utils/contrast-apca-config";
import { a11yForTheme } from "@/utils/a11y-baseline";
import { describeThemeSurfaces, type SurfaceLadderContract } from "@/utils/surface-ladder";
import { evaluateTheme } from "@/utils/theme-verified";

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
  const slug = normalizeThemeId(id);
  const checks = PRESET_CHECKS;
  const lifecycle = lifecycleOf(slug);

  try {
    // 已发布 → 公开可读；未发布但属于当前用户 → 也允许（同 getViewableTheme 的语义）
    const theme = await resolveRouteTheme(id, {
      visibility: "viewable",
      preset: "raw",
    });
    const { rules, assertions, results, source, verification } = evaluateTheme(
      theme.slug,
      theme.displayName,
      theme.styles
    );
    const isPreset = theme.builtIn;
    return NextResponse.json(
      {
        slug: theme.slug,
        label: theme.displayName,
        rules,
        assertions,
        assertionResults: results,
        // hard = 可复算的断言，advisory = 判不了的散文；两者都能被 agent 分辨
        constraints: ruleConstraints(rules, theme.styles, results),
        lifecycle,
        source: isPreset ? source : "derived",
        coverage: isPreset && source === "curated" ? "curated" : "derived",
        // 第一道门：WCAG 对比度（checks 里的配对）
        checks,
        // 第二道门：WCAG 已放行但 APCA 不达标的配对（角色阈值见 checks.apca）
        apca: summarizeThemeContrastApca(theme.styles),
        // 第四道腿：真机审计（独立来源，不参与 verified；未跑过就如实说没跑）
        a11y: a11yForTheme(theme.slug),
        // 面层关系：每模式的台阶、明度差与判定；内置预设带上已声明偏离及其理由
        surfaces: isPreset
          ? describeThemeSurfaces(theme.styles, SURFACE_LADDER, theme.slug)
          : describeThemeSurfaces(theme.styles, SURFACE_LADDER),
        // 第三道门：对比度 + 规则 + CJK 三项都过才 verified；依据随响应返回，不只给布尔
        cjk: verification.cjk,
        verified: verification,
      },
      { headers: themeCacheHeaders(isPreset) }
    );
  } catch (error) {
    // 跨 bundle 时 instanceof 会失效，按 name 判定（与 /themes/[themeId] 一致）
    if (!isThemeNotFound(error)) throw error;
    return themeNotFoundResponse(slug);
  }
}
