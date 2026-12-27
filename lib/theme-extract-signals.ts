/** 从 HTML/CSS 文本里提取主题信号；纯函数，方便单测与限制输出大小。 */

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const FUNC_COLOR = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^)]*\)/gi;
const VARIABLE = /--([A-Za-z0-9_-]+)\s*:\s*([^;}]+)/g;
const FONT_FAMILY = /font-family\s*:\s*([^;}]+)/gi;

const MAX_VARIABLES = 120;
const MAX_COLORS = 60;
/** 计数 Map 的上限：极端页面可有上万种不同颜色，只保留先出现的前 N 种参与排序。 */
export const MAX_TRACKED_COLORS = 300;
const MAX_FONTS = 10;
const MAX_VALUE_CHARS = 120;

export type ThemeSignals = {
  variables: Record<string, string>;
  colors: string[];
  fonts: string[];
};

export function extractThemeSignals(cssTexts: string[]): ThemeSignals {
  const variables: Record<string, string> = {};
  const colorCounts = new Map<string, number>();
  const fonts = new Set<string>();

  const countColor = (color: string) => {
    const current = colorCounts.get(color);
    if (current !== undefined) {
      colorCounts.set(color, current + 1);
    } else if (colorCounts.size < MAX_TRACKED_COLORS) {
      colorCounts.set(color, 1);
    }
  };

  for (const text of cssTexts) {
    for (const match of text.matchAll(VARIABLE)) {
      const name = match[1];
      const value = (match[2] ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_VALUE_CHARS);
      if (!name || !value) continue;
      if (Object.keys(variables).length >= MAX_VARIABLES && !(name in variables)) continue;
      variables[name] = value;
      if (/^font-(sans|serif|mono)$/.test(name)) fonts.add(value);
    }

    for (const match of text.matchAll(HEX)) {
      countColor(match[0].toLowerCase());
    }
    for (const match of text.matchAll(FUNC_COLOR)) {
      countColor(match[0].toLowerCase().replace(/\s+/g, " ").slice(0, MAX_VALUE_CHARS));
    }

    for (const match of text.matchAll(FONT_FAMILY)) {
      const value = (match[1] ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_VALUE_CHARS);
      if (value) fonts.add(value);
    }
  }

  const colors = [...colorCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_COLORS)
    .map(([color]) => color);

  return {
    variables,
    colors,
    fonts: [...fonts].slice(0, MAX_FONTS),
  };
}

/** 收集内联 <style> 的内容；不解析样式表链接。 */
export function extractInlineStyles(html: string): string[] {
  const styles: string[] = [];
  for (const match of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (match[1]) styles.push(match[1]);
  }
  return styles;
}

/** 收集同源的样式表链接（最多 limit 个）。 */
export function extractStylesheetHrefs(
  html: string,
  baseUrl: string,
  limit = 3
): string[] {
  const base = new URL(baseUrl);
  const hrefs: string[] = [];

  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) continue;
    const hrefMatch = /href\s*=\s*["']([^"']+)["']/i.exec(tag);
    const href = hrefMatch?.[1];
    if (!href) continue;

    try {
      const url = new URL(href, base);
      if (url.origin !== base.origin) continue;
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      hrefs.push(url.toString());
      if (hrefs.length >= limit) break;
    } catch {
      // 相对地址解析失败就跳过
    }
  }

  return hrefs;
}
