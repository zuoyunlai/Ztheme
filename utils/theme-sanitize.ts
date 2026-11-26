import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { normalizeColorInput } from "./color-input";
import { isColorToken } from "./token-kinds";

type Mode = "light" | "dark";
export interface DroppedColor {
  mode: Mode;
  key: string;
  raw: string;
  brand?: string;
}

export interface SanitizeResult {
  styles: ThemeStyles;
  dropped: DroppedColor[];
}

function sanitizeSet(
  candidate: Partial<ThemeStyleProps> | undefined,
  fallback: Partial<ThemeStyleProps> | undefined,
  mode: Mode,
  dropped: DroppedColor[],
  brand?: string
): Partial<ThemeStyleProps> {
  const out: Partial<ThemeStyleProps> = { ...candidate };
  for (const [key, value] of Object.entries(candidate ?? {})) {
    if (typeof value !== "string" || !isColorToken(key)) continue;
    const normalized = normalizeColorInput(value);
    if (normalized) {
      (out as Record<string, string>)[key] = normalized;
      continue;
    }
    dropped.push({ mode, key, raw: value, brand });
    const fallbackValue = (fallback as Record<string, unknown> | undefined)?.[key];
    if (typeof fallbackValue === "string") (out as Record<string, string>)[key] = fallbackValue;
    else delete (out as Record<string, unknown>)[key];
  }
  return out;
}

/**
 * 列出解析后仍无法识别的颜色键（导入前的即时反馈用）。
 *
 * 只检查颜色键：`radius`、`font-sans` 这类值不是颜色，走同一个校验会误报。
 */
export function findInvalidColors(
  lightColors: Partial<ThemeStyleProps>,
  darkColors: Partial<ThemeStyleProps>
): { light: string[]; dark: string[] } {
  const pick = (set: Partial<ThemeStyleProps>) =>
    Object.entries(set)
      .filter(([key, value]) => isColorToken(key) && typeof value === "string" && !normalizeColorInput(value))
      .map(([key]) => key);
  return { light: pick(lightColors), dark: pick(darkColors) };
}

/**
 * CSS 导入的落点：正在编辑品牌就进品牌，否则进默认集。
 *
 * 抽成纯函数是为了可测——这段以前混在 hook 里，只能靠手点界面验证，
 * 而「导入时改错集」正是最容易悄悄发生、又最难发现的错。
 */
export function mergeImportedColors(
  styles: ThemeStyles,
  lightColors: Partial<ThemeStyleProps>,
  darkColors: Partial<ThemeStyleProps>,
  brandId: string | null | undefined
): ThemeStyles {
  const brandSet = brandId ? styles.brands?.[brandId] : undefined;
  if (!brandId || !brandSet) {
    return {
      ...styles,
      light: { ...styles.light, ...lightColors },
      dark: { ...styles.dark, ...darkColors },
    };
  }
  return {
    ...styles,
    brands: {
      ...styles.brands,
      [brandId]: {
        light: { ...brandSet.light, ...lightColors },
        dark: { ...brandSet.dark, ...darkColors },
      },
    },
  };
}

/**
 * 程序化写入的统一闸门（AI 生成、CSS 导入走这里）。
 *
 * 手输框靠 `normalizeColorInput` 单点校验，但这两条路径是批量灌 values，
 * 以前完全不过滤：模型吐出 `oklch(...)` 之外的怪值、或用户贴进非法 hex，
 * 都会原样进 store，再被当 CSS 变量丢掉 —— 表现同样是「生成了但颜色没变」。
 *
 * 非法颜色回退到 fallback（通常是当前主题）并记录到 dropped，调用方决定怎么提示。
 */
export function sanitizeThemeStyles(candidate: ThemeStyles, fallback: ThemeStyles): SanitizeResult {
  const dropped: DroppedColor[] = [];
  const styles: ThemeStyles = {
    ...candidate,
    light: sanitizeSet(candidate.light, fallback.light, "light", dropped) as ThemeStyleProps,
    dark: sanitizeSet(candidate.dark, fallback.dark, "dark", dropped) as ThemeStyleProps,
  };

  if (candidate.brands) {
    const brands: NonNullable<ThemeStyles["brands"]> = {};
    for (const [id, set] of Object.entries(candidate.brands)) {
      brands[id] = {
        light: sanitizeSet(set.light, fallback.brands?.[id]?.light ?? fallback.light, "light", dropped, id),
        dark: sanitizeSet(set.dark, fallback.brands?.[id]?.dark ?? fallback.dark, "dark", dropped, id),
      };
    }
    styles.brands = brands;
  }

  return { styles, dropped };
}
