import { FontCategory, FontInfo } from "@/types/fonts";
import { cjkFallbackFor, isCjkFamily } from "@/lib/cjk-fonts";
import { isSystemFontFamily } from "@/utils/fonts/plan";
import { GENERIC_FAMILY_LIST, firstConcreteFamilyIn } from "@/utils/fonts/stack";
import { withCjkStack } from "@/utils/preset-fonts";

/** 各字体类别的系统回退栈（唯一真源，FONT_CATEGORIES 与 buildFontFamily 共用）。 */
export const SYSTEM_FONTS_FALLBACKS = {
  "sans-serif": "ui-sans-serif, sans-serif, system-ui",
  serif: "ui-serif, serif",
  monospace: "ui-monospace, monospace",
  display: "ui-serif, serif",
  handwriting: "cursive",
} as const;

// Categories mapped to their display names and common fallbacks
export const FONT_CATEGORIES = {
  "sans-serif": {
    label: "无衬线",
    fallback: SYSTEM_FONTS_FALLBACKS["sans-serif"],
  },
  serif: {
    label: "Serif",
    fallback: SYSTEM_FONTS_FALLBACKS.serif,
  },
  monospace: {
    label: "Monospace",
    fallback: SYSTEM_FONTS_FALLBACKS.monospace,
  },
  display: {
    label: "Display",
    fallback: SYSTEM_FONTS_FALLBACKS.display,
  },
  handwriting: {
    label: "Handwriting",
    fallback: SYSTEM_FONTS_FALLBACKS.handwriting,
  },
} as const;

// Fallback fonts if the JSON file doesn't exist
// Must be in Sync with the Built-in Fonts
export const FALLBACK_FONTS: FontInfo[] = [
  // Sans Serif fonts
  {
    family: "Inter",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Roboto",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Open Sans",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Poppins",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Montserrat",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Outfit",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Plus Jakarta Sans",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "DM Sans",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Geist",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Oxanium",
    category: "sans-serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Architects Daughter",
    category: "handwriting",
    variants: ["400", "600", "700"],
    variable: false,
  },
  // Serif fonts
  {
    family: "Merriweather",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Playfair Display",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Lora",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Source Serif 4",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Libre Baskerville",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Space Grotesk",
    category: "serif",
    variants: ["400", "600", "700"],
    variable: false,
  },
  // Monospace fonts
  {
    family: "JetBrains Mono",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Fira Code",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: true,
  },
  {
    family: "Source Code Pro",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "IBM Plex Mono",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Roboto Mono",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Space Mono",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: false,
  },
  {
    family: "Geist Mono",
    category: "monospace",
    variants: ["400", "600", "700"],
    variable: true,
  },
  // ---- 中文字体（Google Fonts 上的开源字族，OFL 授权）----
  // 只会在用户显式选中时，通过 lib/fonts-cdn 的 CSS 地址加载；CJK 字形是整包文件
  // （Noto Sans SC 的 TTF 在 10MB 量级），绝不下发到默认字体栈——默认栈用系统字体。
  {
    family: "Noto Sans SC",
    category: "sans-serif",
    variants: ["400", "500", "700"],
    variable: true,
  },
  {
    family: "Noto Serif SC",
    category: "serif",
    variants: ["400", "500", "700"],
    variable: true,
  },
  {
    family: "Noto Sans TC",
    category: "sans-serif",
    variants: ["400", "500", "700"],
    variable: true,
  },
  {
    family: "ZCOOL XiaoWei",
    category: "serif",
    variants: ["400"],
    variable: false,
  },
  {
    family: "ZCOOL QingKe HuangYou",
    category: "display",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Ma Shan Zheng",
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
  {
    family: "Long Cang",
    category: "handwriting",
    variants: ["400"],
    variable: false,
  },
];

// Build font-family value for CSS
// e.g., font: "Inter", category: "sans-serif" -> "Inter, ui-sans-serif, system-ui, sans-serif"
export function buildFontFamily(fontFamily: string, category: FontCategory): string {
  // 中文字体补一条简体回退链，避免只声明一个家族时落到系统默认宋体
  const fallback = isCjkFamily(fontFamily)
    ? cjkFallbackFor(category)
    : SYSTEM_FONTS_FALLBACKS[category];
  const stack = `${fontFamily}, ${fallback}`;
  // 以前这里对拉丁字体只给 ui-sans-serif / serif 这类通用回退，用户一选 Inter，
  // 默认栈里的苹方/雅黑就被冲掉了——保存下来的主题永远过不了 CJK 判定。
  // 现在统一走同一份补链逻辑：选什么字体都保留中文回退；等宽不补（CJK 等宽生态小）。
  if (category === "sans-serif" || category === "serif") {
    return withCjkStack(stack, category === "serif" ? "serif" : "sans");
  }
  return stack;
}

// Extract font family name from CSS font-family value
// e.g., "Inter, ui-sans-serif, system-ui, sans-serif" -> "Inter"
// 统一走 stack.ts 的 firstConcreteFamilyIn（跳过任意位置的 generic 关键字）；
// 若首个具体家族本身是平台自带字体（Georgia / Segoe UI / 苹方等），视为系统栈返回 null。
export function extractFontFamily(fontFamilyValue: string): string | null {
  const family = firstConcreteFamilyIn(fontFamilyValue, GENERIC_FAMILY_LIST);
  if (!family || isSystemFontFamily(family)) return null;
  return family;
}

// Check if a font is available using the native document.fonts API
export function isFontLoaded(family: string, weight = "400"): boolean {
  if (typeof document === "undefined" || !document.fonts) return false;

  // Use the native FontFaceSet.check() method
  return document.fonts.check(`${weight} 16px "${family}"`);
}

// Wait for a font to load using the native document.fonts API
export async function waitForFont(
  family: string,
  weight = "400",
  timeout = 3000
): Promise<boolean> {
  if (typeof document === "undefined" || !document.fonts) return false;

  const font = `${weight} 16px "${family}"`;

  try {
    // Use the native document.fonts.load() method
    await Promise.race([
      document.fonts.load(font),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), timeout)),
    ]);

    return document.fonts.check(font);
  } catch {
    return false;
  }
}

export const SYSTEM_FONTS: string[] = [...GENERIC_FAMILY_LIST];
