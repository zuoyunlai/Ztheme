import { defaultThemeState } from "../config/theme";
import type { ThemeStyles } from "../types/theme";
import { defaultPresets } from "./theme-presets";

/**
 * 内置预设的「补默认值」逻辑：不依赖 zustand store，服务端与脚本可直接用。
 * 读取用户已保存主题（需要 store）的 getPresetThemeStyles 留在 theme-preset-helper。
 */
export function mergePresetWithDefaults(presetStyles: {
  light?: Partial<ThemeStyles["light"]>;
  dark?: Partial<ThemeStyles["dark"]>;
  brands?: ThemeStyles["brands"];
}): ThemeStyles {
  const defaultTheme = defaultThemeState.styles;
  return {
    light: {
      ...defaultTheme.light,
      ...(presetStyles.light || {}),
    },
    dark: {
      ...defaultTheme.dark,
      ...(presetStyles.light || {}),
      ...(presetStyles.dark || {}),
    },
    // 品牌是整块可选集：漏了它，保存/切换多品牌主题后品牌会静默消失
    ...(presetStyles.brands ? { brands: presetStyles.brands } : {}),
  };
}

/** Get built-in theme styles by name (without using store). Returns null if missing. */
export function getBuiltInThemeStyles(name: string): { name: string; styles: ThemeStyles } | null {
  const preset = defaultPresets[name];
  if (!preset) return null;

  return {
    name: preset.label || name,
    styles: mergePresetWithDefaults(preset.styles),
  };
}
