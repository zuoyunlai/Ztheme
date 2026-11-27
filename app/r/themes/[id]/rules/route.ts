import { NextResponse } from "next/server";

import { getViewableTheme } from "@/actions/themes";
import { PRESET_CHECKS, deriveRules, getPresetRules } from "@/utils/preset-rules";
import { summarizeThemeContrastApca } from "@/utils/contrast-apca-config";
import { defaultPresets } from "@/utils/theme-presets";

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
  const slug = id.replace(/\.json$/, "");
  const checks = PRESET_CHECKS;
  const preset = defaultPresets[slug];

  if (preset) {
    const { rules, source } = getPresetRules(slug, preset.label ?? slug, preset.styles);
    return NextResponse.json(
      {
        slug,
        label: preset.label,
        rules,
        source,
        coverage: source === "curated" ? "curated" : "derived",
        checks,
        // 第二道门：WCAG 已放行但 APCA 不达标的配对（角色阈值见 checks.apca）
        apca: summarizeThemeContrastApca(preset.styles),
      },
      { headers: { "cache-control": "public, max-age=3600" } }
    );
  }

  try {
    // 已发布 → 公开可读；未发布但属于当前用户 → 也允许（同 getViewableTheme 的语义）
    const theme = await getViewableTheme(slug);
    const rules = deriveRules(theme.name ?? slug, theme.styles);
    return NextResponse.json(
      {
        slug,
        label: theme.name,
        rules,
        source: "derived",
        coverage: "derived",
        checks,
        apca: summarizeThemeContrastApca(theme.styles),
      },
      // 可能含私有主题的派生结果，不进共享缓存
      { headers: { "cache-control": "private, no-store" } }
    );
  } catch (error) {
    // 跨 bundle 时 instanceof 会失效，按 name 判定（与 /themes/[themeId] 一致）
    if ((error as Error)?.name !== "ThemeNotFoundError") throw error;
    return NextResponse.json({ error: "theme_not_found", slug }, { status: 404 });
  }
}
