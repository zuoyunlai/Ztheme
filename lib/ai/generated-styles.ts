import { defaultThemeState } from "@/config/theme";
import type { ThemeStyleProps, ThemeStyles, ThemeStylesWithoutSpacing } from "@/types/theme";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { sanitizeThemeValues } from "@/utils/theme-value-guard";

/**
 * 模型生成主题的清洗（最终结果与流式分片共用同一套）。
 *
 * 模型输出只保证「是字符串」，不保证是安全颜色/CSS 值。求解器会原样搬运
 * 它不认识的键，所以必须在求值前归一：非法色回退默认集，声明逃逸
 * （url()/expression 之类）在这里被清掉，之后 stream 与落盘拿到的是同一份安全结果。
 */
export function sanitizeModelStyles(styles: ThemeStylesWithoutSpacing): ThemeStylesWithoutSpacing {
  const candidate = {
    light: { ...defaultThemeState.styles.light, ...styles.light },
    dark: { ...defaultThemeState.styles.dark, ...styles.dark },
  } as ThemeStyles;
  const normalized = sanitizeThemeStyles(candidate, defaultThemeState.styles).styles;
  const guarded = sanitizeThemeValues(normalized, defaultThemeState.styles).styles;
  return { light: guarded.light, dark: guarded.dark };
}

function pickPartialSet(value: unknown): Partial<ThemeStyleProps> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Partial<ThemeStyleProps>)
    : {};
}

/**
 * 流式分片同样是模型原始输出，不能不经清洗直接下发。
 *
 * 与最终结果不同，分片可能还没有 light/dark 或缺键，因此只保留已出现的键
 * （非法值回退到默认值），不把整套默认主题塞进每个分片。
 */
export function sanitizeStreamingStyles(value: unknown): Partial<ThemeStyles> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as { light?: unknown; dark?: unknown };
  if (raw.light === undefined && raw.dark === undefined) return null;

  const candidate = {
    light: pickPartialSet(raw.light),
    dark: pickPartialSet(raw.dark),
  } as ThemeStyles;
  const normalized = sanitizeThemeStyles(candidate, defaultThemeState.styles).styles;
  const guarded = sanitizeThemeValues(normalized, defaultThemeState.styles).styles;
  if (Object.keys(guarded.light).length === 0 && Object.keys(guarded.dark).length === 0) {
    return null;
  }
  return { light: guarded.light, dark: guarded.dark };
}
