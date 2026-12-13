import type { ThemeStyles } from "@/types/theme";
import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";

import { normalizeThemeId } from "./theme-path";

export interface PresetThemeView {
  id: string;
  name: string;
  styles: ThemeStyles;
}

/**
 * 内置预设不是数据库行：按 slug 现场解析成主题视图。
 * 页面、OG 图与目录页共用同一条「预设优先」口径。
 */
export function resolvePresetTheme(rawId: string): PresetThemeView | null {
  const slug = normalizeThemeId(rawId);
  const preset = defaultPresets[slug];
  if (!preset) return null;
  return {
    id: slug,
    name: presetDisplayName(slug, preset.label),
    styles: preset.styles as ThemeStyles,
  };
}
