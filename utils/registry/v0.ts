import { ThemeStyles, ThemeStyleProps } from "@/types/theme";
import { colorFormatter } from "@/utils/color-converter";
import { getShadowMap } from "@/utils/shadows";
import { extractFontFamily } from "@/utils/fonts";
import { firstFamily } from "@/utils/fonts/stack";
import { brandCssBlocks } from "@/utils/brand-css";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import { mergeStylesWithDefaults } from "@/utils/theme-styles";
import {
  FONT_TOKEN_KEYS,
  colorThemeInlineLines,
  colorVariableLines,
} from "@/utils/token-kinds";

type FontConfig = {
  family: string;
  variable: string;
  variableName: string;
};

function toVariableName(fontFamily: string): string {
  // "Plus Jakarta Sans" -> "plusJakartaSans"
  const words = fontFamily.split(/\s+/);
  return words
    .map((word, i) => (i === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join("");
}

function toCssVariable(fontFamily: string): string {
  // "Plus Jakarta Sans" -> "--font-plus-jakarta-sans"
  return `--font-${fontFamily.toLowerCase().replace(/\s+/g, "-")}`;
}

function extractGoogleFonts(themeStyles: ThemeStyles): FontConfig[] {
  const fonts: FontConfig[] = [];
  const seen = new Set<string>();

  for (const key of FONT_TOKEN_KEYS) {
    const fontValue = themeStyles.light[key] || themeStyles.dark[key];
    if (!fontValue) continue;

    const family = extractFontFamily(fontValue);
    if (!family || seen.has(family)) continue;

    seen.add(family);
    fonts.push({
      family,
      variable: toCssVariable(family),
      variableName: toVariableName(family),
    });
  }

  return fonts;
}

function formatColor(color: string): string {
  return colorFormatter(color, "oklch");
}

/** v0 的变量块：颜色令牌共用导出顺序，`--radius` 位于 chart-5 之后。 */
function renderV0ColorVariables(styles: ThemeStyleProps): string {
  return colorVariableLines(styles, formatColor, {
    after: {
      "chart-5": [
        { name: "radius", value: styles.radius },
        { name: "border-width", value: styles["border-width"] ?? "1px" },
      ],
    },
  }).join("\n");
}

export function generateV0GlobalsCss(themeStyles: ThemeStyles): string {
  // 历史数据里可能有注入值；生成前先兜底，非法键直接删掉，由默认值补位
  const safeStyles = sanitizeStylesForExport(themeStyles);
  const { light, dark } = mergeStylesWithDefaults({
    light: safeStyles.light,
    dark: safeStyles.dark,
  });

  const lightShadows = getShadowMap({ styles: { light, dark }, currentMode: "light" });
  const darkShadows = getShadowMap({ styles: { light, dark }, currentMode: "dark" });

  const lightVars = renderV0ColorVariables(light);
  const darkVars = renderV0ColorVariables(dark);

  // 多品牌：v0 导出的 globals.css 也要带 [data-brand] 段，否则装进 v0 后品牌丢失
  const brands = safeStyles.brands;
  const brandBlocks = brands
    ? brandCssBlocks(
        Object.keys(brands)
          .sort()
          .flatMap((id) => {
            const brand = brands[id];
            if (!brand) return [];
            const brandStyles = mergeStylesWithDefaults({
              light: brand.light,
              dark: brand.dark,
            });
            return [
              {
                id,
                light: renderV0ColorVariables(brandStyles.light),
                dark: renderV0ColorVariables(brandStyles.dark),
              },
            ];
          })
      )
    : "";

  // Get font values with fallbacks
  // Transform "Roboto Mono, sans-serif" -> "Roboto Mono, Roboto Mono Fallback"
  const formatFontWithFallback = (fontValue: string): string => {
    const firstFont = firstFamily(fontValue) ?? "";
    return `${firstFont}, ${firstFont} Fallback`;
  };

  const fontSans = formatFontWithFallback(light["font-sans"]);
  const fontMono = formatFontWithFallback(light["font-mono"]);
  const fontSerif = formatFontWithFallback(light["font-serif"]);

  return `@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

@theme inline {
  --font-sans: ${fontSans};
  --font-mono: ${fontMono};
  --font-serif: ${fontSerif};
${colorThemeInlineLines().join("\n")}
  --radius-xs: calc(var(--radius) - 6px);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
  --radius-2xl: calc(var(--radius) + 8px);
  --radius-3xl: calc(var(--radius) + 12px);
  --radius-4xl: calc(var(--radius) + 16px);
}

:root {
${lightVars}
  --shadow-2xs: ${lightShadows["shadow-2xs"]};
  --shadow-xs: ${lightShadows["shadow-xs"]};
  --shadow-sm: ${lightShadows["shadow-sm"]};
  --shadow: ${lightShadows["shadow"]};
  --shadow-md: ${lightShadows["shadow-md"]};
  --shadow-lg: ${lightShadows["shadow-lg"]};
  --shadow-xl: ${lightShadows["shadow-xl"]};
  --shadow-2xl: ${lightShadows["shadow-2xl"]};
}

.dark {
${darkVars}
  --shadow-2xs: ${darkShadows["shadow-2xs"]};
  --shadow-xs: ${darkShadows["shadow-xs"]};
  --shadow-sm: ${darkShadows["shadow-sm"]};
  --shadow: ${darkShadows["shadow"]};
  --shadow-md: ${darkShadows["shadow-md"]};
  --shadow-lg: ${darkShadows["shadow-lg"]};
  --shadow-xl: ${darkShadows["shadow-xl"]};
  --shadow-2xl: ${darkShadows["shadow-2xl"]};
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
}
${brandBlocks}`;
}

export function generateV0LayoutTsx(themeStyles: ThemeStyles): string {
  const safeStyles = sanitizeStylesForExport(themeStyles);
  const fonts = extractGoogleFonts(safeStyles);
  const hasFonts = fonts.length > 0;

  // Generate font imports
  const fontImports = hasFonts
    ? `import { ${fonts.map((f) => f.family.replace(/\s+/g, "_")).join(", ")} } from "next/font/google";`
    : "";

  // Generate font declarations
  const fontDeclarations = fonts
    .map(
      (f) => `const _${f.variableName} = ${f.family.replace(/\s+/g, "_")}({ subsets: ["latin"] });`
    )
    .join("\n");

  const htmlClassName = hasFonts ? `className="font-sans"` : "";

  return `import type { Metadata } from "next";
${fontImports}
import "./globals.css";

export const metadata: Metadata = {
  title: "Create Next App",
  description: "Generated by create next app",
};

${fontDeclarations}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" ${htmlClassName}>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}`;
}

export function generateV0PageTsx(themeName: string): string {
  return `/**
 * This is a demo page to showcase the theme's color palette.
 * Feel free to replace this with your actual app's logic.
 */

function ColorSwatch({ name, bgClass }: { name: string; bgClass: string }) {
  return (
    <div className="group relative">
      <div
        className={\`aspect-square rounded-lg border border-border/50 \${bgClass} transition-transform duration-100 group-hover:scale-102\`}
      />
      <p className="mt-2 text-xs text-muted-foreground font-mono text-center truncate">{name}</p>
    </div>
  );
}

export default function Page() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      {/* Hero Section */}
      <div className="relative overflow-hidden border-b border-border">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5" />
        <div className="relative max-w-5xl mx-auto px-6 py-20">
          <h1 className="text-6xl font-bold tracking-tight text-balance">{${JSON.stringify(themeName)}}</h1>
        </div>
      </div>

      {/* Color Palette */}
      <div className="border-t border-border bg-muted/30">
        <div className="max-w-5xl mx-auto px-6 py-16">
          <h2 className="text-2xl font-semibold mb-2">调色板</h2>
          <p className="text-muted-foreground mb-10">该主题包含的全部设计变量。</p>

          <div className="grid gap-10">
            {/* Core Colors */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">核心</h3>
              <div className="grid grid-cols-4 md:grid-cols-8 gap-4">
                <ColorSwatch name="background" bgClass="bg-background" />
                <ColorSwatch name="foreground" bgClass="bg-foreground" />
                <ColorSwatch name="primary" bgClass="bg-primary" />
                <ColorSwatch name="primary-fg" bgClass="bg-primary-foreground" />
                <ColorSwatch name="secondary" bgClass="bg-secondary" />
                <ColorSwatch name="secondary-fg" bgClass="bg-secondary-foreground" />
                <ColorSwatch name="accent" bgClass="bg-accent" />
                <ColorSwatch name="accent-fg" bgClass="bg-accent-foreground" />
              </div>
            </div>

            {/* UI Colors */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">UI 元素</h3>
              <div className="grid grid-cols-4 md:grid-cols-8 gap-4">
                <ColorSwatch name="card" bgClass="bg-card" />
                <ColorSwatch name="card-fg" bgClass="bg-card-foreground" />
                <ColorSwatch name="popover" bgClass="bg-popover" />
                <ColorSwatch name="popover-fg" bgClass="bg-popover-foreground" />
                <ColorSwatch name="muted" bgClass="bg-muted" />
                <ColorSwatch name="muted-fg" bgClass="bg-muted-foreground" />
                <ColorSwatch name="border" bgClass="bg-border" />
                <ColorSwatch name="input" bgClass="bg-input" />
              </div>
            </div>

            {/* Status & Chart */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">状态与图表</h3>
              <div className="grid grid-cols-4 md:grid-cols-8 gap-4">
                <ColorSwatch name="destructive" bgClass="bg-destructive" />
                <ColorSwatch name="ring" bgClass="bg-ring" />
                <ColorSwatch name="chart-1" bgClass="bg-chart-1" />
                <ColorSwatch name="chart-2" bgClass="bg-chart-2" />
                <ColorSwatch name="chart-3" bgClass="bg-chart-3" />
                <ColorSwatch name="chart-4" bgClass="bg-chart-4" />
                <ColorSwatch name="chart-5" bgClass="bg-chart-5" />
              </div>
            </div>

            {/* Sidebar */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">侧栏</h3>
              <div className="grid grid-cols-4 md:grid-cols-8 gap-4">
                <ColorSwatch name="sidebar" bgClass="bg-sidebar" />
                <ColorSwatch name="sidebar-fg" bgClass="bg-sidebar-foreground" />
                <ColorSwatch name="sidebar-primary" bgClass="bg-sidebar-primary" />
                <ColorSwatch name="sidebar-accent" bgClass="bg-sidebar-accent" />
                <ColorSwatch name="sidebar-border" bgClass="bg-sidebar-border" />
                <ColorSwatch name="sidebar-ring" bgClass="bg-sidebar-ring" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-border py-8">
        <div className="max-w-5xl mx-auto px-6 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">由 Ztheme 构建</p>
        </div>
      </footer>
    </main>
  );
}`;
}

export type V0RegistryFile = {
  path: string;
  content: string;
  type: "registry:file" | "registry:page";
  target: string;
};

export type V0RegistryPayload = {
  name: string;
  files: V0RegistryFile[];
  type: "registry:item";
};

export function generateV0RegistryPayload(
  themeName: string,
  themeStyles: ThemeStyles
): V0RegistryPayload {
  return {
    name: themeName,
    type: "registry:item",
    files: [
      {
        path: "app/globals.css",
        content: generateV0GlobalsCss(themeStyles),
        type: "registry:file",
        target: "app/globals.css",
      },
      {
        path: "app/layout.tsx",
        content: generateV0LayoutTsx(themeStyles),
        type: "registry:page",
        target: "app/layout.tsx",
      },
      {
        path: "app/page.tsx",
        content: generateV0PageTsx(themeName),
        type: "registry:page",
        target: "app/page.tsx",
      },
    ],
  };
}
