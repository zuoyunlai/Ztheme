import { ThemeEditorState } from "@/types/editor";
import { extractFontFamily } from "@/utils/fonts";
import type { FontTokenKey } from "@/utils/token-kinds";

export const getAppliedThemeFont = (
  state: ThemeEditorState,
  fontKey: FontTokenKey
): string | null => {
  const currentStyles = state.styles[state.currentMode];
  const fontValue = currentStyles[fontKey];

  // 解析逻辑统一在 utils/fonts（extractFontFamily → stack.ts 的 firstConcreteFamilyIn）。
  return extractFontFamily(fontValue);
};
