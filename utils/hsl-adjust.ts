import { converter, formatHex, Hsl } from "culori";

import type { ThemeStyles } from "@/types/theme";
import { isColorToken } from "./token-kinds";

export interface HslAdjustment {
  hueShift: number;
  saturationScale: number;
  lightnessScale: number;
}

/** 按色相/饱和度/亮度调整单个颜色；解析不了的原样返回（不制造新值）。 */
export function adjustColorByHsl(
  color: string,
  hueShift: number,
  saturationScale: number,
  lightnessScale: number
): string {
  const hsl = converter("hsl")(color);
  const h = hsl?.h;
  const s = hsl?.s;
  const l = hsl?.l;

  if (h === undefined || s === undefined || l === undefined) {
    return color;
  }

  const adjustedHsl = {
    h: (((h + hueShift) % 360) + 360) % 360,
    s: Math.min(1, Math.max(0, s * saturationScale)),
    l: Math.min(1, Math.max(0.1, l * lightnessScale)),
  };

  const out = converter("hsl")(adjustedHsl as Hsl);
  return formatHex(out);
}

/**
 * 品牌集跟着一起调色。
 *
 * 之前 HSL 调整重建 styles 时只写了 light/dark，**brands 整块被丢掉**；
 * 用户调一次色相，多品牌就静默没了。这里既保留、也按同一组参数调整。
 */
export function adjustBrandsByHsl(brands: ThemeStyles["brands"], adjustment: HslAdjustment): ThemeStyles["brands"] {
  if (!brands) return brands;

  const adjustSet = (set: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(set).map(([key, value]) => [
        key,
        typeof value === "string" && isColorToken(key)
          ? adjustColorByHsl(value, adjustment.hueShift, adjustment.saturationScale, adjustment.lightnessScale)
          : value,
      ])
    );

  return Object.fromEntries(
    Object.entries(brands).map(([id, set]) => [
      id,
      {
        light: adjustSet(set.light as Record<string, unknown>),
        dark: adjustSet(set.dark as Record<string, unknown>),
      },
    ])
  ) as ThemeStyles["brands"];
}
