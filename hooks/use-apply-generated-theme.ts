import { useEditorStore } from "@/store/editor-store";
import { ThemeStyles } from "@/types/theme";
import { mergeThemeStylesWithDefaults } from "@/utils/theme-styles";
import { toast } from "@/components/ui/use-toast";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { sanitizeThemeValues } from "@/utils/theme-value-guard";

import { describeContrastRepair, repairThemeContrast } from "@/utils/ai/contrast-repair";

export function applyGeneratedTheme(themeStyles: ThemeStyles, suggestedName?: string) {
  const { themeState, setThemeState, setSuggestedThemeName } = useEditorStore.getState();
  // 名字只是保存对话框的预填建议，不写进 token，也不改 preset
  setSuggestedThemeName(suggestedName ?? null);

  // Merge the generated theme styles with the default theme styles
  // if the generated theme styles are missing a value, use the default theme styles
  const mergedStyles = mergeThemeStylesWithDefaults(themeStyles);
  // 模型给的色值不可信：非法色回退到当前主题，否则会静默变成无效 CSS 变量
  const { styles: safeStyles, dropped } = sanitizeThemeStyles(mergedStyles, themeState.styles);
  if (dropped.length > 0) {
    console.warn("[ai] 已丢弃非法色值：", dropped.length, dropped.slice(0, 5));
    // 用户得知道「生成结果里有几个色没生效」，否则只会觉得模型不听话
    toast({
      title: "部分颜色无效",
      description:
        dropped.length + " 个非法色值已回退为当前主题的值：" + dropped.slice(0, 3).map((d) => d.key).join("、"),
    });
  }

  // 过了非法色这一关，挡住字体/长度/透明度里的声明逃逸
  const { styles: guardedStyles, dropped: unsafeValues } = sanitizeThemeValues(
    safeStyles,
    themeState.styles
  );
  if (unsafeValues.length > 0) {
    console.warn("[ai] 已回退不安全的主题值：", unsafeValues.slice(0, 5));
    toast({
      title: "部分主题值无效",
      description:
        unsafeValues.length +
        " 个不安全的令牌值已回退为当前主题的值：" +
        unsafeValues.slice(0, 3).map((d) => d.key).join("、"),
    });
  }

  // 过了非法色这一关，再过对比度这一关：模型稳定地交出「白字压浅灰」这类 1.61:1，
  // 以前只在发布时才提示、AI 路径根本不查。这里先修，修不动才告知。
  const contrast = repairThemeContrast(guardedStyles);
  const contrastNote = describeContrastRepair(contrast);
  if (contrastNote) {
    toast({
      title: contrast.remaining.length ? "对比度仍有问题" : "已自动修正对比度",
      description: contrastNote,
    });
  }
  const finalStyles = contrast.styles;

  if (!document.startViewTransition) {
    setThemeState({
      ...themeState,
      styles: finalStyles,
    });
  } else {
    document.startViewTransition(() => {
      setThemeState({
        ...themeState,
        styles: finalStyles,
      });
    });
  }
}
