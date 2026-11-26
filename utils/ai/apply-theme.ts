import { useEditorStore } from "@/store/editor-store";
import { ThemeStyles } from "@/types/theme";
import { mergeThemeStylesWithDefaults } from "@/utils/theme-styles";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";

export function applyGeneratedTheme(themeStyles: ThemeStyles) {
  const { themeState, setThemeState } = useEditorStore.getState();

  // Merge the generated theme styles with the default theme styles
  // if the generated theme styles are missing a value, use the default theme styles
  const mergedStyles = mergeThemeStylesWithDefaults(themeStyles);
  // 模型给的色值不可信：非法色回退到当前主题，否则会静默变成无效 CSS 变量
  const { styles: safeStyles, dropped } = sanitizeThemeStyles(mergedStyles, themeState.styles);
  if (dropped.length > 0) {
    console.warn("[ai] 已丢弃非法色值：", dropped.length, dropped.slice(0, 5));
  }

  if (!document.startViewTransition) {
    setThemeState({
      ...themeState,
      styles: safeStyles,
    });
  } else {
    document.startViewTransition(() => {
      setThemeState({
        ...themeState,
        styles: safeStyles,
      });
    });
  }
}
