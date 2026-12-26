import { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { colorFormatter } from "@/utils/color-converter";
import { parse as parseColor } from "culori";
import { brandRegistryCss } from "./brand-css";
import { getShadowMap } from "@/utils/shadows";
import { getPresetRegistrySource } from "./preset-source";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import { mergeStylesWithDefaults } from "@/utils/theme-styles";
import { COLOR_TOKEN_KEYS } from "@/utils/token-kinds";

// Convert HSL color to the format expected by shadcn registry
const convertToRegistryColor = (color: string): string => {
  return colorFormatter(color, "oklch");
};

// Helper to get a value from either dark or light theme
const getThemeValue = (
  dark: ThemeStyleProps,
  light: ThemeStyleProps,
  key: keyof ThemeStyleProps
): string => {
  return dark[key] || light[key] || "";
};

// Convert theme styles to registry format
const convertThemeStyles = (styles: ThemeStyles) => {
  const { light, dark } = styles;

  const convertTheme = (theme: ThemeStyleProps): ThemeStyleProps => {
    // 克隆后再改写：原实现直接改入参，会污染调用方的 themeStyles
    const result: ThemeStyleProps = { ...theme };

    // 缺值/非法值不写键：调用方随后展开默认值。
    // 以前无条件写 `convertColor(color || "")`，空串会把默认值覆盖成
    // `--background: ;`，并且每个键都打一条 "Failed to convert color" 堆栈。
    for (const key of COLOR_TOKEN_KEYS) {
      const color = theme[key];
      if (typeof color !== "string" || !color || !parseColor(color)) {
        delete (result as Partial<ThemeStyleProps>)[key];
        continue;
      }
      result[key] = convertToRegistryColor(color);
    }

    return result;
  };

  const merged = mergeStylesWithDefaults({
    light: convertTheme(light),
    dark: convertTheme(dark),
  });
  return { light: merged.light, dark: merged.dark };
};

// 与 scripts/generate-theme-registry.ts 同源：name 一律用 slug，样式走统一合并逻辑
export const generateThemeRegistryFromPreset = (slug: string) => {
  const source = getPresetRegistrySource(slug);
  return generateThemeRegistryItemFromStyles(source.slug, source.styles);
};

export const generateThemeRegistryItemFromStyles = (
  name: string,
  themeStyles: ThemeStyles
) => {
  // 历史数据可能带注入值；导出前先删掉非法键，默认值会补位
  const safeStyles = sanitizeStylesForExport(themeStyles);
  const { light, dark } = convertThemeStyles(safeStyles);

  // Generate shadow variables for both light and dark modes
  const lightShadows = getShadowMap({
    styles: { light, dark },
    currentMode: "light",
  });
  const darkShadows = getShadowMap({
    styles: { light, dark },
    currentMode: "dark",
  });

  // 同上：$schema 只是编辑器提示，不属于 registry 契约，删掉可让产出不带第三方域名
  const registryItem = {
    name,
    type: "registry:style",
    css: {
      "@layer base": {
        body: {
          "letter-spacing": "var(--tracking-normal)",
        },
      },
      // 多品牌：registry 装下来也要带 [data-brand] 变量，否则品牌静默消失
      ...brandRegistryCss(safeStyles.brands, colorFormatter),
    },
    cssVars: {
      theme: {
        "font-sans":
          getThemeValue(dark, light, "font-sans") || "Inter, sans-serif",
        "font-mono": getThemeValue(dark, light, "font-mono") || "monospace",
        "font-serif": getThemeValue(dark, light, "font-serif") || "serif",
        radius: getThemeValue(dark, light, "radius") || "0.5rem",
        "border-width": light["border-width"] || dark["border-width"] || "1px",
        "tracking-tighter": "calc(var(--tracking-normal) - 0.05em)",
        "tracking-tight": "calc(var(--tracking-normal) - 0.025em)",
        "tracking-wide": "calc(var(--tracking-normal) + 0.025em)",
        "tracking-wider": "calc(var(--tracking-normal) + 0.05em)",
        "tracking-widest": "calc(var(--tracking-normal) + 0.1em)",
      },
      light: {
        ...light,
        "shadow-2xs": lightShadows["shadow-2xs"],
        "shadow-xs": lightShadows["shadow-xs"],
        "shadow-sm": lightShadows["shadow-sm"],
        shadow: lightShadows["shadow"],
        "shadow-md": lightShadows["shadow-md"],
        "shadow-lg": lightShadows["shadow-lg"],
        "shadow-xl": lightShadows["shadow-xl"],
        "shadow-2xl": lightShadows["shadow-2xl"],
        "tracking-normal":
          getThemeValue(dark, light, "letter-spacing") || "0em",
        spacing: getThemeValue(dark, light, "spacing") || "0.25rem",
      },
      dark: {
        ...dark,
        "shadow-2xs": darkShadows["shadow-2xs"],
        "shadow-xs": darkShadows["shadow-xs"],
        "shadow-sm": darkShadows["shadow-sm"],
        shadow: darkShadows["shadow"],
        "shadow-md": darkShadows["shadow-md"],
        "shadow-lg": darkShadows["shadow-lg"],
        "shadow-xl": darkShadows["shadow-xl"],
        "shadow-2xl": darkShadows["shadow-2xl"],
      },
    },
  };

  return registryItem;
};
