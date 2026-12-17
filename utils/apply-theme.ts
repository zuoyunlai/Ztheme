import { ThemeEditorState } from "@/types/editor";
import { colorFormatter } from "./color-converter";
import { applyStyleToElement } from "./apply-style-to-element";
import { collectThemeCssVars } from "./theme-apply-core.mjs";
import {
  COMMON_STYLES,
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "@/config/theme";

type Theme = "dark" | "light";

const updateThemeClass = (root: HTMLElement, mode: Theme) => {
  if (mode === "light") {
    root.classList.remove("dark");
  } else {
    root.classList.add("dark");
  }
};

/**
 * 把颜色转成 HSL 字符串（仅用于无障碍夹具页导出 CSS / 历史兼容）。
 *
 * 运行时 applyThemeToElement 与首屏 ThemeScript 已统一写入原始 CSS 颜色值
 * （oklch/hsl/hex 都合法），不再做 HSL 变换，否则首屏与 hydration 后会有色差。
 */
export const formatThemeColorForElement = (value: string): string =>
  colorFormatter(value, "hsl", "4");

// Exported function to apply theme styles to an element
export const applyThemeToElement = (
  themeState: ThemeEditorState,
  rootElement: HTMLElement
) => {
  const { currentMode: mode, styles: themeStyles } = themeState;

  if (!rootElement) return;

  updateThemeClass(rootElement, mode);

  // 与首屏内联脚本共用同一份变量集合：common 取 light、颜色取 mode、
  // 阴影派生变量按 mode 合并默认后计算，写入前仍过 applyStyleToElement 校验。
  const vars = collectThemeCssVars(
    themeStyles,
    mode,
    COMMON_STYLES,
    defaultLightThemeStyles,
    defaultDarkThemeStyles
  );
  for (const [key, value] of Object.entries(vars)) {
    applyStyleToElement(rootElement, key, value);
  }
};
