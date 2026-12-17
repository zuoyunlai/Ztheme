import { isColorToken } from "./token-kinds.mjs";

export { isColorToken };

/** 主题的全部颜色令牌（唯一真源，编辑器分组、导出器与类型均从这里派生）。 */
export const COLOR_TOKEN_KEYS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
] as const;

export type ColorTokenKey = (typeof COLOR_TOKEN_KEYS)[number];

/** 主题的字体令牌（字体槽、校验与导出共用）。 */
export const FONT_TOKEN_KEYS = ["font-sans", "font-serif", "font-mono"] as const;

export type FontTokenKey = (typeof FONT_TOKEN_KEYS)[number];

/**
 * 颜色令牌的 CSS 声明行（两空格缩进，无尾随换行）。
 *
 * 所有导出目标（代码面板、v0、registry）共用同一份顺序与键集，
 * 避免新增令牌时某个导出漏掉或顺序分叉。
 */
export function colorVariableLines(
  styles: Partial<Record<ColorTokenKey, string>>,
  formatColor: (color: string) => string,
  options: {
    /** 在某个令牌之后插入额外声明（如 v0 的 --radius 位于 chart-5 之后）。 */
    after?: Partial<Record<ColorTokenKey, ReadonlyArray<{ name: string; value: string }>>>;
  } = {}
): string[] {
  const lines: string[] = [];
  for (const key of COLOR_TOKEN_KEYS) {
    // 品牌集是 partial：缺值仍原样交给 formatColor，保持既有输出语义
    lines.push(`  --${key}: ${formatColor(styles[key] as string)};`);
    for (const extra of options.after?.[key] ?? []) {
      lines.push(`  --${extra.name}: ${extra.value};`);
    }
  }
  return lines;
}

/** Tailwind v4 `@theme inline` 的颜色映射行（`--color-x: var(--x)`）。 */
export function colorThemeInlineLines(): string[] {
  return COLOR_TOKEN_KEYS.map((key) => `  --color-${key}: var(--${key});`);
}
