import { FontInfo, GoogleFont, GoogleFontsAPIResponse } from "@/types/fonts";

import { loadFont } from "./registry";

export const GOOGLE_FONTS_API_URL = "https://www.googleapis.com/webfonts/v1/webfonts";

export async function fetchGoogleFonts(googleFontsApiKey: string | undefined): Promise<FontInfo[]> {
  try {
    if (!googleFontsApiKey) throw new Error("需要 Google Fonts API key");

    const response = await fetch(`${GOOGLE_FONTS_API_URL}?key=${googleFontsApiKey}`);

    if (!response.ok) throw new Error(`Google Fonts API error: ${response.status}`);

    const data: GoogleFontsAPIResponse = await response.json();

    // Transform to our format
    const fonts: FontInfo[] = data.items.map((font: GoogleFont) => ({
      family: font.family,
      category: font.category,
      variants: font.variants,
      variable: font.variants.some(
        (variant: string) => variant.includes("wght") || variant.includes("ital,wght")
      ),
    }));

    console.log(`✅ Fetched ${fonts.length} fonts from Google Fonts API`);
    return fonts;
  } catch (error) {
    console.error("获取 Google Fonts 失败：", error);
    throw error;
  }
}

/**
 * 加载一个字体家族（保留旧函数名，调用方语义不变）。
 *
 * 走哪条通道（系统 / 自托管 / CJK 特例 / Google CDN）由 `plan.ts` 决定，
 * "只注入一次 + 失败可观测"由 `registry.ts` 决定。这里不再自己拼 URL、也不再
 * 按权重分键——那样会让同一家族出现多份样式表（见报告 §2.2 / §2.3）。
 */
export function loadGoogleFont(family: string): void {
  if (typeof document === "undefined") return;
  loadFont(family);
}
