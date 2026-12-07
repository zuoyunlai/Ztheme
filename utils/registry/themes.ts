import {
  defaultDarkThemeStyles,
  defaultLightThemeStyles,
} from "@/config/theme";
import { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { colorFormatter } from "@/utils/color-converter";
import { parse as parseColor } from "culori";
import { brandRegistryCss } from "./brand-css";
import { getShadowMap } from "@/utils/shadows";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

// Convert HSL color to the format expected by shadcn registry
const convertToRegistryColor = (color: string): string => {
  return colorFormatter(color, "oklch");
};

const COLOR_KEYS: Array<keyof ThemeStyleProps> = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
];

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
    for (const key of COLOR_KEYS) {
      const color = theme[key];
      if (typeof color !== "string" || !color || !parseColor(color)) {
        delete (result as Partial<ThemeStyleProps>)[key];
        continue;
      }
      result[key] = convertToRegistryColor(color);
    }

    return result;
  };

  return {
    light: { ...defaultLightThemeStyles, ...convertTheme(light) },
    dark: { ...defaultDarkThemeStyles, ...convertTheme(dark) },
  };
};

// This method will do the same as "generateThemeRegistry" from `scripts/generate-theme-registry.ts`
export const generateThemeRegistryFromPreset = (name: string) => {
  const builtIn = getBuiltInThemeStyles(name);
  if (!builtIn) throw new Error("未知预设：" + name);
  return generateThemeRegistryItemFromStyles(builtIn.name, builtIn.styles);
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
