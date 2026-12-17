import type { ThemeStyles } from "../types/theme";
import { presetDisplayName } from "./preset-names";
import { defaultPresets } from "./theme-presets";
import { mergeStylesWithDefaults } from "./theme-styles";

/**
 * 内置预设的「补默认值」逻辑：不依赖 zustand store，服务端与脚本可直接用。
 * 读取用户已保存主题（需要 store）的 getPresetThemeStyles 留在 theme-preset-helper。
 */
export function mergePresetWithDefaults(presetStyles: {
  light?: Partial<ThemeStyles["light"]>;
  dark?: Partial<ThemeStyles["dark"]>;
  brands?: ThemeStyles["brands"];
}): ThemeStyles {
  return mergeStylesWithDefaults(presetStyles, { inheritLightIntoDark: true });
}

export type BuiltInPreset = {
  slug: string;
  /** 英文原名（预设数据里的 label，缺失回落 slug）；机器可读字段与兼容用途。 */
  label: string;
  /** 展示名：中文主名优先，回落英文 label / slug；页面、卡片、规则与 registry 用。 */
  displayName: string;
  /** 原始样式（未补默认值）。 */
  rawStyles: ThemeStyles;
  /** 补满默认值后的样式。 */
  styles: ThemeStyles;
};

/**
 * 内置预设的唯一解析入口：一次查表同时给出英文原名、展示名、原始样式与合并样式。
 *
 * 路由层、registry 源数据与主题详情页都从这里取，避免各自决定
 * 「name 用英文 label 还是中文主名」「样式要不要补默认值」。
 */
export function resolveBuiltInPreset(slug: string): BuiltInPreset | null {
  const preset = defaultPresets[slug];
  if (!preset) return null;

  return {
    slug,
    label: preset.label || slug,
    displayName: presetDisplayName(slug, preset.label),
    rawStyles: preset.styles as ThemeStyles,
    styles: mergePresetWithDefaults(preset.styles),
  };
}

/** Get built-in theme styles by name (without using store). Returns null if missing. */
export function getBuiltInThemeStyles(name: string): { name: string; styles: ThemeStyles } | null {
  const preset = resolveBuiltInPreset(name);
  if (!preset) return null;

  return {
    name: preset.label,
    styles: preset.styles,
  };
}
