import { ValidationError } from "@/types/errors";
import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { FONT_TOKEN_KEYS } from "@/utils/token-kinds";

/**
 * 主题令牌值的写入门槛与导出兜底。
 *
 * 历史教训：schema 里所有键都是 `z.string()`，于是 `font-sans: "Arial; position:fixed"`
 * 会被原样保存，再被拼进 `<html style>`、registry 的 CSS、v0 生成的 TSX——
 * 最后在别人的项目里变成一条规则注入或一段可执行代码。
 *
 * 这里按“值的语义”而不是“键名”做白名单：
 * - 字体：只允许字体族名会出现的字符；
 * - 长度：数字 + CSS 长度单位，或 calc/min/max/clamp 的受限表达式；
 * - 阴影透明度：0..1 的数字；
 * - 其余（颜色、shadow-color）：统一拒绝 `; { } < > \ @`、`url(` 与控制字符。
 */

const FONT_KEYS = new Set<string>(FONT_TOKEN_KEYS);

const LENGTH_KEYS = new Set([
  "radius",
  "border-width",
  "spacing",
  "letter-spacing",
  "shadow-blur",
  "shadow-spread",
  "shadow-offset-x",
  "shadow-offset-y",
]);

// 字体族名：字母（含 CJK）、数字、空格、逗号、单双引号、点、下划线、连字符
const FONT_VALUE_RE = /^[\p{L}\p{N}\s,'"_.\-]+$/u;
// 允许字体栈里引用项目自己的合法变量（var(--font-sans)），仍拒绝其它函数/符号
const FONT_VAR_RE = /var\(--[a-z0-9-]+\)/gi;
const LENGTH_VALUE_RE = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|pt|pc|in|cm|mm)?$/i;
const LENGTH_FUNCTION_RE = /^(?:calc|min|max|clamp)\([-\d\s.,+*/%a-z]+\)$/i;
const OPACITY_RE = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const SAFE_KEY_RE = /^[a-z0-9-]+$/;
const BRAND_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

const FORBIDDEN_CSS = /[;{}<>\\@]/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** 颜色/未知值共用：不允许能逃出当前声明或引入外部资源的写法。 */
function isSafeCssValue(value: string): boolean {
  if (!value || value.length > 400) return false;
  if (CONTROL_CHARS.test(value)) return false;
  if (FORBIDDEN_CSS.test(value)) return false;
  if (/url\s*\(/i.test(value)) return false;
  if (/expression\s*\(/i.test(value)) return false;
  return true;
}

export function isSafeBrandId(id: string): boolean {
  return BRAND_ID_RE.test(id);
}

/** 返回 null 表示安全；否则返回人类可读的原因。 */
export function themeValueIssue(key: string, value: unknown): string | null {
  if (typeof value !== "string") return "不是字符串";
  if (!SAFE_KEY_RE.test(key)) return "非法键名";

  const raw = value.trim();
  if (!raw) return "空值";

  if (FONT_KEYS.has(key)) {
    const withoutVars = raw.replace(FONT_VAR_RE, "");
    if (!FONT_VALUE_RE.test(withoutVars)) return "字体栈含非法字符";
    return null;
  }

  if (key === "shadow-opacity") {
    const n = Number(raw);
    if (!OPACITY_RE.test(raw) || !Number.isFinite(n) || n < 0 || n > 1) {
      return "阴影透明度必须是 0..1 的数字";
    }
    return null;
  }

  if (LENGTH_KEYS.has(key)) {
    if (key === "letter-spacing" && raw === "normal") return null;
    if (key === "border-width" && raw.startsWith("-")) return "边框粗细不能为负数";
    if (LENGTH_VALUE_RE.test(raw) || LENGTH_FUNCTION_RE.test(raw)) return null;
    return "长度值格式不合法";
  }

  // shadow-color 与所有颜色令牌：只做 CSS 值逃逸检查，不做颜色合法性判断
  if (!isSafeCssValue(raw)) return "含可逃出 CSS 声明/规则的字符";
  return null;
}

export type UnsafeThemeValue = {
  path: string;
  key: string;
  value: string;
  reason: string;
};

function collectSet(
  scope: string,
  set: Partial<ThemeStyleProps> | undefined,
  out: UnsafeThemeValue[]
) {
  for (const [key, value] of Object.entries(set ?? {})) {
    const reason = themeValueIssue(key, value);
    if (reason) {
      out.push({ path: scope, key, value: String(value), reason });
    }
  }
}

export function findUnsafeThemeValues(styles: ThemeStyles): UnsafeThemeValue[] {
  const out: UnsafeThemeValue[] = [];
  collectSet("light", styles.light, out);
  collectSet("dark", styles.dark, out);

  for (const [brandId, brand] of Object.entries(styles.brands ?? {})) {
    if (!isSafeBrandId(brandId)) {
      out.push({
        path: `brand:${brandId}`,
        key: "brand-id",
        value: brandId,
        reason: "品牌 id 只允许小写 slug",
      });
      continue;
    }
    collectSet(`brand:${brandId}.light`, brand.light, out);
    collectSet(`brand:${brandId}.dark`, brand.dark, out);
  }

  return out;
}

export function assertThemeValuesSafe(styles: ThemeStyles): void {
  const issues = findUnsafeThemeValues(styles);
  if (issues.length === 0) return;
  throw new ValidationError("主题包含不安全的令牌值", {
    issues: issues.slice(0, 10),
  });
}

export interface SanitizeThemeValuesResult {
  styles: ThemeStyles;
  dropped: UnsafeThemeValue[];
}

function sanitizeSet(
  scope: string,
  candidate: Partial<ThemeStyleProps> | undefined,
  fallback: Partial<ThemeStyleProps> | undefined,
  dropped: UnsafeThemeValue[]
): Partial<ThemeStyleProps> {
  const out: Partial<ThemeStyleProps> = { ...candidate };

  for (const [key, value] of Object.entries(candidate ?? {})) {
    const reason = themeValueIssue(key, value);
    if (!reason) continue;

    dropped.push({ path: scope, key, value: String(value), reason });
    const fallbackValue = (fallback as Record<string, unknown> | undefined)?.[key];
    if (typeof fallbackValue === "string" && !themeValueIssue(key, fallbackValue)) {
      (out as Record<string, string>)[key] = fallbackValue;
    } else {
      delete (out as Record<string, unknown>)[key];
    }
  }

  return out;
}

/** AI/导入等程序化写入：非法值回退到当前主题，并逐项报告。 */
export function sanitizeThemeValues(
  candidate: ThemeStyles,
  fallback: ThemeStyles
): SanitizeThemeValuesResult {
  const dropped: UnsafeThemeValue[] = [];
  const styles: ThemeStyles = {
    ...candidate,
    light: sanitizeSet("light", candidate.light, fallback.light, dropped) as ThemeStyleProps,
    dark: sanitizeSet("dark", candidate.dark, fallback.dark, dropped) as ThemeStyleProps,
  };

  if (candidate.brands) {
    const brands: NonNullable<ThemeStyles["brands"]> = {};
    for (const [brandId, brand] of Object.entries(candidate.brands)) {
      if (!isSafeBrandId(brandId)) {
        dropped.push({
          path: `brand:${brandId}`,
          key: "brand-id",
          value: brandId,
          reason: "品牌 id 只允许小写 slug",
        });
        continue;
      }
      const fallbackBrand = fallback.brands?.[brandId];
      brands[brandId] = {
        light: sanitizeSet(
          `brand:${brandId}.light`,
          brand.light,
          fallbackBrand?.light ?? fallback.light,
          dropped
        ),
        dark: sanitizeSet(
          `brand:${brandId}.dark`,
          brand.dark,
          fallbackBrand?.dark ?? fallback.dark,
          dropped
        ),
      };
    }
    styles.brands = brands;
  }

  return { styles, dropped };
}

/**
 * 导出/展示前的兜底：直接把非法键删掉，让生成器用默认值补位。
 * 用于处理历史数据——写入门槛上线前落库的恶意/脏值仍可能在库里。
 */
export function sanitizeStylesForExport(styles: ThemeStyles): ThemeStyles {
  const cleanSet = (set: Partial<ThemeStyleProps>) =>
    Object.fromEntries(
      Object.entries(set).filter(([key, value]) => themeValueIssue(key, value) === null)
    ) as ThemeStyleProps;

  let brands: NonNullable<ThemeStyles["brands"]> | undefined;
  if (styles.brands) {
    brands = {};
    for (const [brandId, brand] of Object.entries(styles.brands)) {
      if (!isSafeBrandId(brandId)) continue;
      brands[brandId] = {
        light: cleanSet(brand.light),
        dark: cleanSet(brand.dark),
      };
    }
  }

  return {
    ...styles,
    light: cleanSet(styles.light),
    dark: cleanSet(styles.dark),
    ...(brands ? { brands } : {}),
  };
}
