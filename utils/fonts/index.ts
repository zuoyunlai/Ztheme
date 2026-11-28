import { FontCategory, FontInfo } from "@/types/fonts";
import { cjkFallbackFor, isCjkFamily } from "@/lib/cjk-fonts";
import { withCjkStack } from "@/utils/preset-fonts";

// Categories mapped to their display names and common fallbacks
export const FONT_CATEGORIES = {
  "sans-serif": {
    label: "无衬线",
    fallback: "ui-sans-serif, system-ui, sans-serif",
  },
  serif: {
    label: "Serif",
    fallback: "ui-serif, Georgia, serif",
  },
  monospace: {
    label: "Monospace",
    fallback:
      "ui-monospace, 'Cascadia Code', 'Source Code Pro', Menlo, Monaco, Consolas, 'Courier New', monospace",
  },
  display: {
    label: "Display",
    fallback: "ui-serif, Georgia, serif",
  },
  handwriting: {
    label: "Handwriting",
    fallback: "cursive",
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
    family: "Source Serif Pro",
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
export function extractFontFamily(fontFamilyValue: string): string | null {
  if (!fontFamilyValue) return null;

  // Split by comma and get the first font
  const firstFont = fontFamilyValue.split(",")[0].trim();

  // Remove quotes if present
  const cleanFont = firstFont.replace(/['"]/g, "");

  // Skip system fonts
  if (SYSTEM_FONTS.includes(cleanFont.toLowerCase())) return null;
  return cleanFont;
}

// Get default weights for a font based on available variants
export function getDefaultWeights(variants: string[]): string[] {
  const weightMap = ["100", "200", "300", "400", "500", "600", "700", "800", "900"];
  const availableWeights = variants.filter((variant) => weightMap.includes(variant));

  if (availableWeights.length === 0) return ["400"]; // Fallback to normal weight

  const preferredWeights = ["400", "500", "600", "700"];
  const selectedWeights = preferredWeights.filter((weight) => availableWeights.includes(weight));

  // If none of the preferred weights are available, use the first two available
  if (selectedWeights.length === 0) {
    const fallbackWeights = availableWeights.slice(0, 2);
    return fallbackWeights.sort((a, b) => parseInt(a) - parseInt(b));
  }

  // Return up to 4 weights, starting with preferred ones
  const finalWeights = [
    ...selectedWeights,
    ...availableWeights.filter((w) => !selectedWeights.includes(w)),
  ].slice(0, 4);

  // Sort weights numerically for Google Fonts API requirement
  return finalWeights.sort((a, b) => parseInt(a) - parseInt(b));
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

export const SYSTEM_FONTS = [
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "system-ui",
  "sans-serif",
  "serif",
  "monospace",
  "cursive",
  "fantasy",
];

export const SYSTEM_FONTS_FALLBACKS = {
  "sans-serif": "ui-sans-serif, sans-serif, system-ui",
  serif: "ui-serif, serif",
  monospace: "ui-monospace, monospace",
  display: "ui-serif, serif",
  handwriting: "cursive",
};
