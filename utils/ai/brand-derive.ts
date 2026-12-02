import { defaultThemeState } from "@/config/theme";
import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { repairThemeContrast } from "@/utils/ai/contrast-repair";
import { normalizeColorInput } from "@/utils/color-input";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { sanitizeThemeValues } from "@/utils/theme-value-guard";
import { isColorToken } from "@/utils/token-kinds";

/** 与提示词一致：只会覆盖这些品牌颜色，不碰字体与圆角。 */
export const BRAND_TOKEN_KEYS = [
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "accent",
  "accent-foreground",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
] as const;

const BRAND_KEYS = new Set<string>(BRAND_TOKEN_KEYS);

type BrandTokens = Record<string, string>;
type BrandBase = { light: Record<string, unknown>; dark: Record<string, unknown> };

function pickBrandTokens(tokens: Record<string, unknown>): BrandTokens {
  const picked: BrandTokens = {};
  for (const [key, value] of Object.entries(tokens)) {
    if (!BRAND_KEYS.has(key) || typeof value !== "string") continue;
    const normalized = normalizeColorInput(value);
    if (!normalized) continue;
    picked[key] = normalized.slice(0, 80);
  }
  return picked;
}

export function buildBrandDeriveInput(base: BrandBase, goal: string) {
  const pickColors = (mode: "light" | "dark") => {
    const picked: BrandTokens = {};
    for (const [key, value] of Object.entries(base[mode])) {
      if (!isColorToken(key) || typeof value !== "string") continue;
      picked[key] = value.slice(0, 80);
    }
    return picked;
  };

  return {
    base: { light: pickColors("light"), dark: pickColors("dark") },
    goal: goal.trim().slice(0, 200),
  };
}

/** 模型输出先过色值/声明逃逸，再做过对比度修复，最后只留品牌颜色键。 */
export function finalizeBrandSuggestion(
  light: Record<string, unknown>,
  dark: Record<string, unknown>
): { light: Partial<ThemeStyleProps>; dark: Partial<ThemeStyleProps> } {
  const requested = {
    light: pickBrandTokens(light),
    dark: pickBrandTokens(dark),
  };

  const candidate: ThemeStyles = {
    light: { ...defaultThemeState.styles.light, ...requested.light },
    dark: { ...defaultThemeState.styles.dark, ...requested.dark },
  };
  const sanitized = sanitizeThemeStyles(candidate, defaultThemeState.styles).styles;
  const guarded = sanitizeThemeValues(sanitized, defaultThemeState.styles).styles;
  const repaired = repairThemeContrast(guarded).styles;

  const take = (mode: "light" | "dark"): Partial<ThemeStyleProps> => {
    const result: Record<string, string> = {};
    for (const key of Object.keys(requested[mode])) {
      result[key] = repaired[mode][key as keyof ThemeStyleProps] as string;
    }
    return result as Partial<ThemeStyleProps>;
  };

  return { light: take("light"), dark: take("dark") };
}
