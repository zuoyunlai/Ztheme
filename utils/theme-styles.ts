import { defaultThemeState } from "@/config/theme";
import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";

/** 允许传入「不完整」的 styles：预设里本来就常缺排版键，合并时用默认值补齐。 */
export type PartialThemeStyles = {
  light?: Partial<ThemeStyleProps>;
  dark?: Partial<ThemeStyleProps>;
  brands?: ThemeStyles["brands"];
};

export function mergeThemeStylesWithDefaults(themeStyles: PartialThemeStyles): ThemeStyles {
  const mergedStyles: ThemeStyles = {
    ...defaultThemeState.styles,
    light: { ...defaultThemeState.styles.light, ...themeStyles.light }, 
    dark: { ...defaultThemeState.styles.dark, ...themeStyles.dark },
    // 品牌集是可选整块，不能被默认集覆盖掉——漏了它保存就会静默丢品牌
    ...(themeStyles.brands ? { brands: themeStyles.brands } : {}),
  };
  return mergedStyles;
}
