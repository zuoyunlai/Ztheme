import { defaultThemeState } from "@/config/theme";
import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";

/** 允许传入「不完整」的 styles：预设里本来就常缺排版键，合并时用默认值补齐。 */
export type PartialThemeStyles = {
  light?: Partial<ThemeStyleProps>;
  dark?: Partial<ThemeStyleProps>;
  brands?: ThemeStyles["brands"];
};

/**
 * 用默认主题补齐 light/dark；`inheritLightIntoDark` 供预设沿用「light 铺进 dark」的口径。
 * 所有补默认值的入口（预设、保存、导入、registry/v0 导出）共用这一份合并逻辑。
 */
export function mergeStylesWithDefaults(
  themeStyles: PartialThemeStyles,
  options: { inheritLightIntoDark?: boolean } = {}
): ThemeStyles {
  const defaults = defaultThemeState.styles;
  return {
    ...defaults,
    light: { ...defaults.light, ...themeStyles.light },
    dark: {
      ...defaults.dark,
      ...(options.inheritLightIntoDark ? themeStyles.light : {}),
      ...themeStyles.dark,
    },
    // 品牌集是可选整块，不能被默认集覆盖掉——漏了它保存就会静默丢品牌
    ...(themeStyles.brands ? { brands: themeStyles.brands } : {}),
  };
}

export function mergeThemeStylesWithDefaults(themeStyles: PartialThemeStyles): ThemeStyles {
  return mergeStylesWithDefaults(themeStyles);
}
