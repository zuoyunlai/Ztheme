import { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { colorFormatter } from "@/utils/color-converter";
import { luminance } from "@/utils/contrast-check";

/**
 * 主题的「导出视图」：把嵌套的 `{light, dark}` token 集拍平成一张扁平表，
 * 让任意导出目标都能用同一套键名取值，不必各自解析结构。
 *
 * 机制来自 iTerm2-Color-Schemes（tools/gen.py `Theme.to_dict()`）：
 * - 键名拍平（那里是 `"Background Color"` → `Background_Color`，这里是 `primary-foreground` → `primary_foreground`）；
 * - 每个颜色值额外提供多种投影（`.hex` / `.rgb` / `.guint16`，这里对应 `_hex` / `_rgb` / `_oklch`）；
 * - 附带派生元数据（`Dark_Theme`、`scheme_name_dashed`，这里对应 `dark_theme`、`slug`）。
 *
 * 刻意只做取值，不做格式化：不同目标对 `hsl()` / `oklch()` / 裸分量的偏好不同，
 * 由格式实现决定取哪个投影。R-03 的格式注册表就建立在这张表上。
 */

/** 颜色令牌键：与 `themeStylePropsSchema` 的颜色字段保持一致。 */
export const COLOR_TOKEN_KEYS = [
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
] as const;

/** 非颜色令牌：字号、圆角、字距、阴影。导出目标拿它们的方式与颜色不同，故分开登记。 */
export const SCALAR_TOKEN_KEYS = [
  "font-sans",
  "font-serif",
  "font-mono",
  "radius",
  "shadow-color",
  "shadow-opacity",
  "shadow-blur",
  "shadow-spread",
  "shadow-offset-x",
  "shadow-offset-y",
  "letter-spacing",
  "spacing",
] as const;

const COLOR_KEY_SET = new Set<string>(COLOR_TOKEN_KEYS);
const SCALAR_KEY_SET = new Set<string>(SCALAR_TOKEN_KEYS);

/** 一个颜色在导出时的全部可用投影。`raw` 是原值，其余是转换结果。 */
export type TokenProjection = {
  raw: string;
  hex: string;
  rgb: string;
  hsl: string;
  oklch: string;
};

export type ModeTokenView = {
  /** 扁平字符串表：下划线键 → 可插值字符串；颜色另有 `_hex` / `_rgb` / `_hsl` / `_oklch` 投影键。 */
  values: Record<string, string>;
  /** 颜色令牌的结构化投影（需要多于一个投影值时优先用它）。 */
  colors: Record<string, TokenProjection>;
};

export type ThemeTokenView = {
  /** 展示名。 */
  name: string;
  /** 由展示名派生的 slug（对应 iTerm2 的 `scheme_name_dashed`）。 */
  slug: string;
  /** 暗色主题判定（对应 iTerm2 的 `Dark_Theme`）。 */
  isDark: boolean;
  light: ModeTokenView;
  dark: ModeTokenView;
  /** 多品牌 token 集：缺失的键回落到默认集。 */
  brands: Record<string, { light: ModeTokenView; dark: ModeTokenView }>;
};

/** `primary-foreground` → `primary_foreground`；已经是下划线/单段的原样返回。 */
export const snakeKey = (key: string): string => key.replace(/-/g, "_");

/** 展示名 → slug。与仓库既有的 `amber-minimal` 风格一致（空格与符号折成单个连字符）。 */
export const slugOf = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * 圆角 → rem 字符串。模板需要的是纯数值（如 `0.625rem`），
 * 而编辑器里可能存 `0.625rem`、`10px` 或裸数字。
 */
export const remOf = (radius: string | undefined): string => {
  const raw = String(radius ?? "").trim();
  if (!raw) return "";
  const rem = raw.match(/^([\d.]+)\s*rem$/);
  if (rem) return raw;
  const px = raw.match(/^([\d.]+)\s*px$/);
  if (px) return `${Number((Number(px[1]) / 16).toFixed(4))}rem`;
  const bare = raw.match(/^([\d.]+)$/);
  if (bare) return `${bare[1]}rem`;
  return raw;
};

/**
 * 编辑器里可能存两种写法：`hsl(217 91% 60%)` 与 Tailwind v3 的裸分量 `217 91% 60%`。
 * 后者是**输出**格式，culori 不吃，所以投影前补壳；`raw` 仍保留原样。
 */
const toParseable = (value: string): string => {
  const text = value.trim();
  return /^[\d.]+(\s+[\d.]+%){2}$/.test(text) ? `hsl(${text})` : text;
};

const projectColor = (value: string): TokenProjection => {
  const parseable = toParseable(value);
  // hsl 从 hex 派生：culori 对无彩色的 oklch（如 `oklch(1 0 0)`）会给出
  // `300 50% 100%` 这种 hue/饱和度失真的结果（色值等价、语义误导），
  // 而编辑器在 v4 下正以 oklch 存值。hex 走一遍再转 hsl 就没有这个问题。
  const hex = colorFormatter(parseable, "hex");
  return {
    raw: value,
    hex,
    rgb: colorFormatter(hex, "rgb"),
    hsl: colorFormatter(hex, "hsl"),
    oklch: colorFormatter(parseable, "oklch"),
  };
};

const buildMode = (props: Partial<ThemeStyleProps> | undefined): ModeTokenView => {
  const values: Record<string, string> = {};
  const colors: Record<string, TokenProjection> = {};
  if (!props) return { values, colors };

  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === "") continue;
    const text = String(value);
    const flat = snakeKey(key);
    values[flat] = text;

    if (COLOR_KEY_SET.has(key)) {
      const projection = projectColor(text);
      colors[flat] = projection;
      values[flat + "_hex"] = projection.hex;
      values[flat + "_rgb"] = projection.rgb;
      values[flat + "_hsl"] = projection.hsl;
      values[flat + "_oklch"] = projection.oklch;
    } else if (SCALAR_KEY_SET.has(key)) {
      values[flat] = text;
    }
  }

  const radiusRem = remOf(props.radius);
  if (radiusRem) values.radius_rem = radiusRem;

  return { values, colors };
};

/** 用品牌的 partial 覆盖默认集；未覆盖的键沿用默认值。 */
const overlay = (
  base: Partial<ThemeStyleProps> | undefined,
  override: Partial<ThemeStyleProps> | undefined
): ModeTokenView => buildMode({ ...base, ...override });

/**
 * 由主题 styles 构建导出视图。
 *
 * 不修改入参；颜色转换失败时 `colorFormatter` 会原样返回，因此投影字段可能等于 `raw`，
 * 调用方据此判断「这个值没被真正解析」而不是拿到一个假的 hex。
 */
export const buildThemeTokenView = (input: {
  name: string;
  styles: ThemeStyles;
}): ThemeTokenView => {
  const { name, styles } = input;
  const light = buildMode(styles.light);
  const dark = buildMode(styles.dark);
  const brands: ThemeTokenView["brands"] = {};

  for (const [brand, pair] of Object.entries(styles.brands ?? {})) {
    brands[brand] = {
      light: overlay(styles.light, pair.light),
      dark: overlay(styles.dark, pair.dark),
    };
  }

  const backgroundLuminance = luminance(styles.dark?.background ?? styles.light?.background);
  return {
    name,
    slug: slugOf(name),
    // 与 iTerm2 的 Dark_Theme 同口径：按底色亮度判，无法判定时按亮色处理（不猜暗色）
    isDark: backgroundLuminance !== null && backgroundLuminance < 0.5,
    light,
    dark,
    brands,
  };
};
