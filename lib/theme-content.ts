import type { ThemeStyles } from "@/types/theme";

/** 主题页展示的核心令牌：颜色名与 CSS 变量一致。 */
export const KEY_COLOR_TOKENS = [
  "background",
  "foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "accent",
  "muted",
  "border",
] as const;

export interface ThemeKeyColor {
  token: string;
  light: string;
  dark: string;
}

export function themeKeyColors(styles: ThemeStyles): ThemeKeyColor[] {
  return KEY_COLOR_TOKENS.map((token) => ({
    token,
    light: styles.light[token] ?? "",
    dark: styles.dark[token] ?? "",
  }));
}

/**
 * 相关主题：从当前主题之后开始按目录顺序取，末尾循环回开头。
 *
 * 内置预设之间轮转，避免所有主题页都链接到同一批页面；社区主题不在
 * 预设表里，按原顺序取前几套。两种情况都是确定性的。
 */
export function relatedThemeSlugs(
  currentSlug: string,
  slugs: readonly string[],
  limit = 6
): string[] {
  const unique = [...new Set(slugs)];
  const index = unique.indexOf(currentSlug);
  const ordered = index >= 0 ? [...unique.slice(index + 1), ...unique.slice(0, index)] : unique;
  return ordered.filter((slug) => slug !== currentSlug).slice(0, limit);
}
