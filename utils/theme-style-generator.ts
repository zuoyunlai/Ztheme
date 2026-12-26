import { ThemeEditorState } from "@/types/editor";
import { colorFormatter } from "./color-converter";
import { ColorFormat } from "../types";
import { getShadowMap } from "./shadows";
import { defaultLightThemeStyles } from "@/config/theme";
import { ThemeStyles } from "@/types/theme";
import { extractFontFamily } from "./fonts";
import { sanitizeStylesForExport } from "./theme-value-guard";
import {
  COLOR_TOKEN_KEYS,
  FONT_TOKEN_KEYS,
  colorThemeInlineLines,
  colorVariableLines,
  type FontTokenKey,
} from "./token-kinds";

type ThemeMode = "light" | "dark";

const generateColorVariables = (
  themeStyles: ThemeStyles,
  mode: ThemeMode,
  formatColor: (color: string) => string
): string => {
  const styles = themeStyles[mode];
  return `\n${colorVariableLines(styles, formatColor).join("\n")}`;
};

const generateFontVariables = (themeStyles: ThemeStyles, mode: ThemeMode): string => {
  const styles = themeStyles[mode];
  return `
  --font-sans: ${styles["font-sans"]};
  --font-serif: ${styles["font-serif"]};
  --font-mono: ${styles["font-mono"]};`;
};

const generateShadowVariables = (shadowMap: Record<string, string>): string => {
  return `
  --shadow-2xs: ${shadowMap["shadow-2xs"]};
  --shadow-xs: ${shadowMap["shadow-xs"]};
  --shadow-sm: ${shadowMap["shadow-sm"]};
  --shadow: ${shadowMap["shadow"]};
  --shadow-md: ${shadowMap["shadow-md"]};
  --shadow-lg: ${shadowMap["shadow-lg"]};
  --shadow-xl: ${shadowMap["shadow-xl"]};
  --shadow-2xl: ${shadowMap["shadow-2xl"]};`;
};

const generateRawShadowVariables = (themeStyles: ThemeStyles, mode: ThemeMode): string => {
  const styles = themeStyles[mode];
  return `
  --shadow-x: ${styles["shadow-offset-x"]};
  --shadow-y: ${styles["shadow-offset-y"]};
  --shadow-blur: ${styles["shadow-blur"]};
  --shadow-spread: ${styles["shadow-spread"]};
  --shadow-opacity: ${styles["shadow-opacity"]};
  --shadow-color: ${styles["shadow-color"]};`;
};

const generateTrackingVariables = (themeStyles: ThemeStyles): string => {
  const styles = themeStyles["light"];
  if (styles["letter-spacing"] === "0em") {
    return "";
  }
  return `

  --tracking-tighter: calc(var(--tracking-normal) - 0.05em);
  --tracking-tight: calc(var(--tracking-normal) - 0.025em);
  --tracking-normal: var(--tracking-normal);
  --tracking-wide: calc(var(--tracking-normal) + 0.025em);
  --tracking-wider: calc(var(--tracking-normal) + 0.05em);
  --tracking-widest: calc(var(--tracking-normal) + 0.1em);`;
};

import { brandCssBlocks } from "./brand-css";

const generateThemeVariables = (
  themeStyles: ThemeStyles,
  mode: ThemeMode,
  formatColor: (color: string) => string
): string => {
  const selector = mode === "dark" ? ".dark" : ":root";
  const colorVars = generateColorVariables(themeStyles, mode, formatColor);
  const fontVars = generateFontVariables(themeStyles, mode);
  const radiusVar = `\n  --radius: ${themeStyles[mode].radius};`;
  // border-width 是公共令牌（与 spacing / letter-spacing 一样只取 light，只在 :root 写一次）
  const borderWidth =
    themeStyles["light"]["border-width"] ?? defaultLightThemeStyles["border-width"] ?? "1px";
  const borderVar = mode === "light" ? `\n  --border-width: ${borderWidth};` : "";
  const shadowVars = generateShadowVariables(
    getShadowMap({ styles: themeStyles, currentMode: mode })
  );
  const rawShadowVars = generateRawShadowVariables(themeStyles, mode);
  const spacingVar =
    mode === "light"
      ? `\n  --spacing: ${themeStyles["light"].spacing ?? defaultLightThemeStyles.spacing};`
      : "";

  const trackingVars =
    mode === "light"
      ? `\n  --tracking-normal: ${themeStyles["light"]["letter-spacing"] ?? defaultLightThemeStyles["letter-spacing"]};`
      : "";

  return (
    selector +
    " {" +
    colorVars +
    fontVars +
    radiusVar +
    borderVar +
    rawShadowVars +
    shadowVars +
    trackingVars +
    spacingVar +
    "\n}"
  );
};

const generateTailwindV4ThemeInline = (themeStyles: ThemeStyles): string => {
  return `@theme inline {
${colorThemeInlineLines().join("\n")}

  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
  --font-serif: var(--font-serif);

  --radius-xs: calc(var(--radius) - 6px);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
  --radius-2xl: calc(var(--radius) + 8px);
  --radius-3xl: calc(var(--radius) + 12px);
  --radius-4xl: calc(var(--radius) + 16px);

  --shadow-2xs: var(--shadow-2xs);
  --shadow-xs: var(--shadow-xs);
  --shadow-sm: var(--shadow-sm);
  --shadow: var(--shadow);
  --shadow-md: var(--shadow-md);
  --shadow-lg: var(--shadow-lg);
  --shadow-xl: var(--shadow-xl);
  --shadow-2xl: var(--shadow-2xl);${generateTrackingVariables(themeStyles)}
}

/* Tailwind v4 has no --border-width-* theme namespace: native border / border-2 are fixed px.
 * Use border-[length:var(--border-width)] (or border-(length:--border-width)) in components.
 * This utility is a convenience for consumers that prefer a named class. */
@utility border-theme {
  border-width: var(--border-width);
}`;
};

const TAILWIND_V3_SIMPLE_COLORS = ["border", "input", "ring", "background", "foreground"] as const;
const TAILWIND_V3_PAIR_BASES = [
  "primary",
  "secondary",
  "destructive",
  "muted",
  "accent",
  "popover",
  "card",
] as const;

/** Tailwind v3 配置的嵌套颜色结构由 COLOR_TOKEN_KEYS 派生（sidebar/chart 按前缀分组）。 */
const renderTailwindV3Colors = (colorFormat: ColorFormat): string => {
  const colorToken = (key: string) =>
    colorFormat === "hsl" ? `"hsl(var(--${key}))"` : `"var(--${key})"`;
  const lines: string[] = [];

  for (const key of TAILWIND_V3_SIMPLE_COLORS) {
    lines.push(`        ${key}: ${colorToken(key)},`);
  }
  for (const base of TAILWIND_V3_PAIR_BASES) {
    lines.push(`        ${base}: {`);
    lines.push(`          DEFAULT: ${colorToken(base)},`);
    lines.push(`          foreground: ${colorToken(`${base}-foreground`)},`);
    lines.push(`        },`);
  }
  lines.push(`        sidebar: {`);
  for (const key of COLOR_TOKEN_KEYS.filter((item) => item.startsWith("sidebar"))) {
    const name = key === "sidebar" ? "DEFAULT" : key.slice("sidebar-".length);
    const rendered = /^[a-z0-9]+$/i.test(name) ? name : `"${name}"`;
    lines.push(`          ${rendered}: ${colorToken(key)},`);
  }
  lines.push(`        },`);
  lines.push(`        chart: {`);
  for (const key of COLOR_TOKEN_KEYS.filter((item) => item.startsWith("chart-"))) {
    lines.push(`          ${key.slice("chart-".length)}: ${colorToken(key)},`);
  }
  lines.push(`        },`);
  return lines.join("\n");
};

const generateTailwindV3Config = (
  _themeStyles: ThemeStyles,
  colorFormat: ColorFormat = "hsl"
): string => {
  return `/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  theme: {
    extend: {
      colors: {
${renderTailwindV3Colors(colorFormat)}
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
      },
    },
  },
}`;
};

const indentBlock = (str: string): string =>
  str
    .split("\n")
    .map((line) => (line.length > 0 ? `  ${line}` : line))
    .join("\n");

/**
 * 多品牌块：每个品牌各出一段 `[data-brand]` / `.dark` 变量。
 *
 * 复用 generateColorVariables，避免再造一套颜色格式化——品牌只覆盖颜色，
 * 字体/圆角/阴影仍取主题主 token（这是刻意的：多品牌通常是同一设计系统的换色）。
 */
const generateBrandBlocks = (
  themeStyles: ThemeStyles,
  formatColor: (color: string) => string
): string => {
  const brands = themeStyles.brands;
  if (!brands) return "";

  const inputs = Object.keys(brands)
    .sort()
    .flatMap((id) => {
      const brand = brands[id];
      if (!brand) return [];
      // 品牌集是 partial（只颜色），生成时只遍历已有键；这里断言成全量仅供复用旧签名
      const brandStyles = { light: brand.light, dark: brand.dark } as unknown as ThemeStyles;
      return [
        {
          id,
          light: generateColorVariables(brandStyles, "light", formatColor),
          dark: generateColorVariables(brandStyles, "dark", formatColor),
        },
      ];
    });

  return brandCssBlocks(inputs);
};

export const generateThemeCode = (
  themeEditorState: ThemeEditorState,
  colorFormat: ColorFormat = "hsl",
  tailwindVersion: "3" | "4" = "3"
): string => {
  if (
    !themeEditorState ||
    !("light" in themeEditorState.styles) ||
    !("dark" in themeEditorState.styles)
  ) {
    throw new Error("Invalid theme styles: missing light or dark mode");
  }

  const themeStyles = sanitizeStylesForExport(themeEditorState.styles as ThemeStyles);
  const formatColor = (color: string) => colorFormatter(color, colorFormat, tailwindVersion);

  const lightTheme = generateThemeVariables(themeStyles, "light", formatColor);
  const darkTheme = generateThemeVariables(themeStyles, "dark", formatColor);
  const brandBlocks = generateBrandBlocks(themeStyles, formatColor);

  if (tailwindVersion === "4") {
    const tailwindV4Theme = generateTailwindV4ThemeInline(themeStyles);

    const bodyLetterSpacing =
      themeStyles["light"]["letter-spacing"] !== "0em"
        ? "\n    letter-spacing: var(--tracking-normal);"
        : "";

    return `@import "tailwindcss";

@custom-variant dark (&:is(.dark *));

${lightTheme}

${darkTheme}

${tailwindV4Theme}${brandBlocks}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;${bodyLetterSpacing}
  }
}`;
  }

  // Tailwind v3
  return `@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
${indentBlock(lightTheme)}

${indentBlock(darkTheme)}
}
${brandBlocks}

@layer base {
  * {
    @apply border-border;
  }
  body {
    @apply bg-background text-foreground;
  }
}`;
};

export const generateTailwindConfigCode = (
  themeEditorState: ThemeEditorState,
  colorFormat: ColorFormat = "hsl",
  _tailwindVersion: "3" | "4" = "3"
): string => {
  if (
    !themeEditorState ||
    !("light" in themeEditorState.styles) ||
    !("dark" in themeEditorState.styles)
  ) {
    throw new Error("Invalid theme styles: missing light or dark mode");
  }

  const themeStyles = sanitizeStylesForExport(themeEditorState.styles as ThemeStyles);
  return generateTailwindV3Config(themeStyles, colorFormat);
};

const FONT_SLOT_META: Record<FontTokenKey, { varName: string; cssVar: string }> = {
  "font-sans": { varName: "fontSans", cssVar: "--font-sans" },
  "font-serif": { varName: "fontSerif", cssVar: "--font-serif" },
  "font-mono": { varName: "fontMono", cssVar: "--font-mono" },
};

const FONT_SLOTS = FONT_TOKEN_KEYS.map((key) => ({
  key,
  ...FONT_SLOT_META[key],
}));

export const generateLayoutCode = (themeEditorState: ThemeEditorState): string => {
  if (
    !themeEditorState ||
    !("light" in themeEditorState.styles) ||
    !("dark" in themeEditorState.styles)
  ) {
    throw new Error("Invalid theme styles: missing light or dark mode");
  }

  const themeStyles = sanitizeStylesForExport(themeEditorState.styles as ThemeStyles);
  const lightStyles = themeStyles.light;

  const googleFonts: { importName: string; varName: string; cssVar: string }[] = [];

  for (const slot of FONT_SLOTS) {
    const fontValue = lightStyles[slot.key];
    const fontFamily = extractFontFamily(fontValue);
    if (fontFamily) {
      googleFonts.push({
        importName: fontFamily.replace(/ /g, "_"),
        varName: slot.varName,
        cssVar: slot.cssVar,
      });
    }
  }

  const comment = `// For adding custom fonts with other frameworks, see:\n// https://tailwindcss.com/docs/font-family`;

  if (googleFonts.length === 0) {
    return `${comment}
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Create Next App",
  description: "Generated by create next app",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}`;
  }

  const importNames = googleFonts.map((f) => f.importName).join(", ");

  const fontConfigs = googleFonts
    .map(
      (f) => `
const ${f.varName} = ${f.importName}({
  subsets: ["latin"],
  variable: "${f.cssVar}",
});`
    )
    .join("\n");

  const classNameParts = googleFonts.map((f) => `\${${f.varName}.variable}`).join(" ");

  return `${comment}
import type { Metadata } from "next";
import { ${importNames} } from "next/font/google";
import "./globals.css";
${fontConfigs}

export const metadata: Metadata = {
  title: "Create Next App",
  description: "Generated by create next app",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={\`${classNameParts} antialiased\`}>
        {children}
      </body>
    </html>
  );
}`;
};
