import { converter, formatHex, parse } from "culori";

import type { ThemeStyles } from "@/types/theme";
import { clampChromaToSrgb } from "./color-gamut";
import { isColorToken } from "./token-kinds";

/**
 * 整体调色（色相 / 饱和度 / 明度）。
 *
 * **计算空间是 OKLCH，不是 HSL。**
 *
 * 历史上这里用的是 HSL 的 l：同一档「变暗 0.8」在黄色上几乎看不出、在蓝色上直接跳一档，
 * 因为 HSL 的 l 不是感知亮度。判定链（contrast-repair / contrast-solve / surface-ladder）
 * 早就改用 OKLCH 的 L 轴了，只有用户手上的这块面板没跟上——这里补上。
 *
 * 参数名与 UI 文案沿用「色相 / 饱和 / 明度」：用户已经习惯，换名字只会增加学习成本；
 * 变的只是数学空间——H 直接转，C 与 L 按比例缩放。
 *
 * 越界处理复用 color-gamut 的色度二分：保住 L 与 H，只降 C，避免逐通道截断把色相拉偏。
 */
export interface HslAdjustment {
  hueShift: number;
  saturationScale: number;
  lightnessScale: number;
}

const oklch = converter("oklch");

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 按 OKLCH 的 H/C/L 调整单个颜色；解析不了的原样返回（不制造新值）。 */
export function adjustColorByOklch(
  color: string,
  hueShift: number,
  saturationScale: number,
  lightnessScale: number
): string {
  const parsed = parse(color);
  if (!parsed) return color;

  const base = oklch(parsed);
  if (!base || base.l === undefined) return color;

  const hue = ((base.h ?? 0) + hueShift) % 360;
  const normalizedHue = hue < 0 ? hue + 360 : hue;
  const lightness = clamp(base.l * lightnessScale, 0.05, 0.99);
  const rawChroma = Math.max(0, (base.c ?? 0) * saturationScale);
  // 越界就二分降色度，保 L 与 H —— 与 utils/color-gamut.ts 同一套口径
  const chroma = clampChromaToSrgb(lightness, rawChroma, normalizedHue);

  const out = formatHex({ mode: "oklch", l: lightness, c: chroma, h: normalizedHue });
  return out ?? color;
}

/**
 * 品牌集跟着一起调色。
 *
 * 之前重建 styles 时只写了 light/dark、**brands 整块被丢掉**；用户调一次色相，
 * 多品牌就静默没了。这里既保留、也按同一组参数调整。
 */
export function adjustBrandsByOklch(
  brands: ThemeStyles["brands"],
  adjustment: HslAdjustment
): ThemeStyles["brands"] {
  if (!brands) return brands;

  const adjustSet = (set: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(set).map(([key, value]) => [
        key,
        typeof value === "string" && isColorToken(key)
          ? adjustColorByOklch(
              value,
              adjustment.hueShift,
              adjustment.saturationScale,
              adjustment.lightnessScale
            )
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
