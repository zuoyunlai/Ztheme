import * as culori from "culori";

import { clampChromaToSrgb } from "./color-gamut";
import { ColorFormat } from "../types";
import { Hsl } from "culori";

export const formatNumber = (num?: number) => {
  if (!num) return "0";
  return num % 1 === 0 ? num : num.toFixed(4);
};

export const formatHsl = (hsl: Hsl) => {
  return `hsl(${formatNumber(hsl.h)} ${formatNumber(hsl.s * 100)}% ${formatNumber(hsl.l * 100)}%)`;
};

export const colorFormatter = (
  colorValue: string,
  format: ColorFormat = "hsl",
  tailwindVersion: "3" | "4" = "3"
): string => {
  try {
    const color = culori.parse(colorValue);
    if (!color) throw new Error("Invalid color input");

    switch (format) {
      case "hsl": {
        const hsl = culori.converter("hsl")(color);
        if (tailwindVersion === "4") {
          return formatHsl(hsl);
        }
        return `${formatNumber(hsl.h)} ${formatNumber(hsl.s * 100)}% ${formatNumber(hsl.l * 100)}%`;
      }
      case "rgb":
        return culori.formatRgb(color); // e.g., "rgb(64, 128, 192)"
      case "oklch": {
        const oklch = culori.converter("oklch")(color);
        // 超界色度先按 sRGB 收口：直接交给 formatHex 会逐通道截断，色相会漂。
        const C = clampChromaToSrgb(oklch.l, oklch.c, oklch.h ?? 0);
        return `oklch(${formatNumber(oklch.l)} ${formatNumber(C)} ${formatNumber(oklch.h)})`;
      }
      case "hex":
        return culori.formatHex(color); // e.g., "#4080c0"
      default:
        return colorValue;
    }
  } catch (error) {
    console.error(`Failed to convert color: ${colorValue}`, error);
    return colorValue;
  }
};

export const convertToHSL = (colorValue: string): string => colorFormatter(colorValue, "hsl");

/**
 * 任意 CSS 颜色 → `#rrggbb`，给 `<input type="color">` 用。
 *
 * 原生取色器只接受 hex：直接喂 oklch()/hsl() 会被浏览器拒绝（控制台警告
 * "does not conform to the required format"），色块显示成黑色，主题里的真实颜色看不见。
 * 解析不了就退回 fallback，绝不把非法值塞进受控 input。
 */
export const toHexColor = (value: string, fallback = "#000000"): string => {
  try {
    const parsed = culori.parse(value);
    if (!parsed) return fallback;
    const hex = culori.formatHex(parsed);
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex : fallback;
  } catch {
    return fallback;
  }
};
