import { defaultPresets } from "@/utils/theme-presets";
import { verifyTheme } from "@/utils/theme-verified";

/**
 * 预设计算一次 verified 结论，供客户端展示。
 *
 * 判定逻辑仍然只有一份（verifyTheme）；这里只是把 42 套的结果在模块加载时算好——
 * 实测 6.5ms，比在每次下拉展开时重算便宜，也不需要为此多生成一个 JSON 产物。
 * 用户保存的主题不在 defaultPresets 里，一律返回 false（它们没有经过预设归一）。
 */
const VERIFIED: Record<string, boolean> = {};

for (const [slug, preset] of Object.entries(defaultPresets)) {
  VERIFIED[slug] = verifyTheme(slug, preset.label ?? slug, preset.styles as never).ok;
}

export function isVerifiedPreset(slug: string): boolean {
  return VERIFIED[slug] === true;
}
