import { z } from "zod";

export const themeStylePropsSchema = z.object({
  background: z.string().describe("The default background color, paired with `foreground`."),
  foreground: z.string().describe("Paired with `background`."),
  card: z.string().describe("The background color for cards, paired with `card-foreground`."),
  "card-foreground": z.string().describe("Paired with `card`."),
  popover: z
    .string()
    .describe("The background color for popovers, paired with `popover-foreground`."),
  "popover-foreground": z.string().describe("Paired with `popover`."),
  primary: z.string().describe("The main color, paired with `primary-foreground`."),
  "primary-foreground": z.string().describe("Paired with `primary`."),
  secondary: z.string().describe("A secondary color, paired with `secondary-foreground`."),
  "secondary-foreground": z.string().describe("Paired with `secondary`."),
  muted: z.string().describe("A muted background color, paired with `muted-foreground`."),
  "muted-foreground": z.string().describe("Paired with `muted`."),
  accent: z
    .string()
    .describe("Subtle color for hover or highlight, paired with `accent-foreground`."),
  "accent-foreground": z.string().describe("Paired with `accent`."),
  destructive: z
    .string()
    .describe("Color for destructive actions, paired with `destructive-foreground`."),
  "destructive-foreground": z.string().describe("Paired with `destructive`."),
  border: z.string().describe("The color for borders."),
  input: z.string().describe("The background color for input fields."),
  ring: z.string().describe("The color for focus rings."),
  "chart-1": z.string(),
  "chart-2": z.string(),
  "chart-3": z.string(),
  "chart-4": z.string(),
  "chart-5": z.string(),
  sidebar: z
    .string()
    .describe("The background color for the sidebar, paired with `sidebar-foreground`."),
  "sidebar-foreground": z.string().describe("Paired with `sidebar`."),
  "sidebar-primary": z
    .string()
    .describe("The primary color for sidebar elements, paired with `sidebar-primary-foreground`."),
  "sidebar-primary-foreground": z.string().describe("Paired with `sidebar-primary`."),
  "sidebar-accent": z
    .string()
    .describe("An accent color for the sidebar, paired with `sidebar-accent-foreground`."),
  "sidebar-accent-foreground": z.string().describe("Paired with `sidebar-accent`."),
  "sidebar-border": z.string().describe("The color for borders within the sidebar."),
  "sidebar-ring": z.string().describe("The color for focus rings within the sidebar."),
  "font-sans": z
    .string()
    .describe(
      "Primary UI font. May be serif, sans, monospace, or display depending on the theme vibe."
    ),
  "font-serif": z.string().describe("The preferred serif font family."),
  "font-mono": z.string().describe("The preferred monospace font family. Used for code blocks."),
  radius: z
    .string()
    .describe("The global border-radius for components. Use 0rem for sharp corners."),
  "border-width": z
    .string()
    .optional()
    .describe("Base border width for controls and surfaces (e.g. 1px, 3px). Defaults to 1px."),
  "shadow-color": z.string(),
  "shadow-opacity": z.string(),
  "shadow-blur": z.string(),
  "shadow-spread": z.string(),
  "shadow-offset-x": z.string(),
  "shadow-offset-y": z.string(),
  "letter-spacing": z.string().describe("The global letter spacing for text."),
  spacing: z.string().optional(),
});

export const themeStylesSchema = z.object({
  light: themeStylePropsSchema,
  dark: themeStylePropsSchema,
  /**
   * 可选的多品牌 token 集（P2）。
   *
   * 存储形态的选择：**一 theme 多 token 集**，而不是「多 theme 互相引用」——
   * 发布一个多品牌主题时它是一个整体条目，避免外键聚合与一致性风险。
   * key 是品牌 id（slug），值是一份完整 token 集。
   */
  brands: z
    .record(
      z.string(),
      // 品牌集只覆盖颜色，故为 partial：缺失的键意味着「沿用默认集」
      z.object({
        light: themeStylePropsSchema.partial(),
        dark: themeStylePropsSchema.partial(),
      })
    )
    .optional(),
});

export type ThemeStyleProps = z.infer<typeof themeStylePropsSchema>;
export type ThemeStyles = z.infer<typeof themeStylesSchema>;

export const themeStylePropsSchemaWithoutSpacing = themeStylePropsSchema.omit({
  spacing: true,
});

export const themeStylesSchemaWithoutSpacing = z.object({
  light: themeStylePropsSchemaWithoutSpacing,
  dark: themeStylePropsSchemaWithoutSpacing,
});

export type ThemeStylesWithoutSpacing = z.infer<typeof themeStylesSchemaWithoutSpacing>;

export interface ThemeEditorPreviewProps {
  styles: ThemeStyles;
  currentMode: "light" | "dark";
}

export interface ThemeEditorControlsProps {
  styles: ThemeStyles;
  currentMode: "light" | "dark";
  onChange: (styles: ThemeStyles) => void;
}

export type ThemePreset = {
  source?: "SAVED" | "BUILT_IN";
  createdAt?: string;
  label?: string;
  styles: {
    light: Partial<ThemeStyleProps>;
    dark: Partial<ThemeStyleProps>;
    brands?: ThemeStyles["brands"];
  };
};

/**
 * 主题行类型。刻意不 InferSelectModel<typeof theme>：
 * 那会让 types/theme 与 db/schema 互相 import（schema 又需要本文件的 ThemeStyles），
 * 字段与 db/schema 的 theme 表保持一致即可。
 */
export type Theme = {
  id: string;
  userId: string;
  name: string;
  styles: ThemeStyles;
  createdAt: Date;
  updatedAt: Date;
};
