import { NextResponse } from "next/server";

import { getPresetRules } from "@/utils/preset-rules";
import { defaultPresets } from "@/utils/theme-presets";

export const dynamic = "force-static";

/**
 * GET /r/themes/<slug>/rules
 *
 * 返回这套预设的「用法规则」（见 utils/preset-rules.ts）。
 * - 主题不存在 → 404
 * - 主题存在但规则未编写 → 200 + rules: null（诚实标注，不编造）
 *
 * 刻意与主 registry 分离：规则不是 token，不该进 cssVars，也不该让
 * 主 registry 负载承担 schema 兼容风险。
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = id.replace(/\.json$/, "");
  const preset = defaultPresets[slug];

  if (!preset) {
    return NextResponse.json({ error: "theme_not_found", slug }, { status: 404 });
  }

  // 人工写的 3 套优先；其余 39 套从令牌派生，source 字段如实标注来源
  const { rules, source } = getPresetRules(slug, preset.label ?? slug, preset.styles);
  return NextResponse.json(
    {
      slug,
      label: preset.label,
      rules,
      source,
      coverage: source === "curated" ? "curated" : "derived",
    },
    { headers: { "cache-control": "public, max-age=3600" } }
  );
}
