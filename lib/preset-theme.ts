import type { ThemeStyles } from "@/types/theme";
import { resolveBuiltInPreset } from "@/utils/theme-preset-defaults";

import { normalizeThemeId } from "./theme-path";

export interface PresetThemeView {
  id: string;
  /** 展示名（中文主名优先，回落英文 label / slug）。 */
  name: string;
  /** 英文原名（缺失回落 slug），供需要英文标识的字段使用。 */
  label: string;
  styles: ThemeStyles;
}

/**
 * 内置预设不是数据库行：按 slug 现场解析成主题视图。
 * 页面、OG 图与目录页共用同一条「预设优先」口径。
 */
export function resolvePresetTheme(rawId: string): PresetThemeView | null {
  const slug = normalizeThemeId(rawId);
  const preset = resolveBuiltInPreset(slug);
  if (!preset) return null;
  return {
    id: slug,
    name: preset.displayName,
    label: preset.label,
    styles: preset.rawStyles,
  };
}
