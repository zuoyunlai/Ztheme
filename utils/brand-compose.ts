import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { isColorToken } from "./token-kinds";

type Mode = "light" | "dark";
const MODES: Mode[] = ["light", "dark"];

/**
 * 把「默认集 + 某品牌颜色」合成面板与预览要看的视图。
 *
 * 品牌只带颜色，所以覆盖的是颜色键；排版类键沿用默认集。
 * brandId 为空 / 不存在时原样返回（编辑默认集）。
 */
export function composeBrandStyles(styles: ThemeStyles, brandId: string | null | undefined): ThemeStyles {
  const brand = brandId ? styles.brands?.[brandId] : undefined;
  if (!brandId || !brand) return styles;
  const next = { ...styles } as ThemeStyles;
  for (const mode of MODES) {
    next[mode] = { ...styles[mode], ...brand[mode] };
  }
  return next;
}

/**
 * 把「视图上的改动」拆回默认集与品牌集。
 *
 * 面板拿到的是合成后的视图，回传的也是合成后的整份 styles；这里逐键对比
 * 视图前后差异，颜色键写进品牌、其余写进默认集。没有品牌编辑时直接采用。
 */
export function applyBrandAwareChange(
  base: ThemeStyles,
  previousView: ThemeStyles,
  nextView: ThemeStyles,
  brandId: string | null | undefined
): ThemeStyles {
  const brand = brandId ? base.brands?.[brandId] : undefined;
  if (!brandId || !brand) return nextView;

  const nextBase: ThemeStyles = { ...base, light: { ...base.light }, dark: { ...base.dark } };
  const nextBrand = { light: { ...brand.light }, dark: { ...brand.dark } };

  for (const mode of MODES) {
    const keys = new Set([...Object.keys(previousView[mode]), ...Object.keys(nextView[mode])]);
    for (const key of keys) {
      const before = (previousView[mode] as Record<string, unknown>)[key];
      const after = (nextView[mode] as Record<string, unknown>)[key];
      if (before === after) continue;
      if (isColorToken(key)) {
        (nextBrand[mode] as Record<string, unknown>)[key] = after;
      } else {
        (nextBase[mode] as Record<string, unknown>)[key] = after;
      }
    }
  }

  nextBase.brands = { ...(base.brands ?? {}), [brandId]: nextBrand };
  return nextBase;
}

/** 新建品牌：从默认集复制一份颜色，保证一开始就有完整的一套 */
export function createBrandFromBase(styles: ThemeStyles): { light: Partial<ThemeStyleProps>; dark: Partial<ThemeStyleProps> } {
  const pick = (mode: Mode) => {
    const out: Partial<ThemeStyleProps> = {};
    for (const [key, value] of Object.entries(styles[mode] as Record<string, unknown>)) {
      if (typeof value === "string" && isColorToken(key)) {
        (out as Record<string, string>)[key] = value;
      }
    }
    return out;
  };
  return { light: pick("light"), dark: pick("dark") };
}
