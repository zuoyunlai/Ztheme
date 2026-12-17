/**
 * 多品牌 CSS 片段生成（P2）。
 *
 * 刻意保持**零依赖纯函数**：输入是已经格式化好的 CSS 声明串，
 * 输出是可直接拼进 globals.css 的文本块。这样它可以被代码生成器、
 * 导出面板、以及测试脚本共用，而不必启动 Next。
 *
 * 约定：品牌通过 `<html data-brand="acme">` 激活；深色模式再叠加 `.dark`，
 * 即 `<html data-brand="acme" class="dark">`。
 */
import type { ThemeStyles } from "@/types/theme";
import { isSafeBrandId } from "./theme-value-guard";

export type BrandCssInput = {
  /** 品牌 id（slug，已做 kebab-case 校验） */
  id: string;
  /** 亮色模式的 CSS 声明串（如 "--background: ...;\n--foreground: ...;"） */
  light: string;
  /** 深色模式的 CSS 声明串 */
  dark: string;
};

const indent = (body: string): string =>
  body
    .split("\n")
    .map((line) => (line.trim() ? `  ${line.trim()}` : line))
    .join("\n");

/** 品牌选择器：浅色 `[data-brand="x"]`，深色 `[data-brand="x"].dark`。 */
export function brandSelectors(id: string): { light: string; dark: string } {
  const light = `[data-brand="${id}"]`;
  return { light, dark: `${light}.dark` };
}

/** 只遍历安全品牌条目（非法 id 直接跳过，避免进入 CSS 选择器）。 */
export function safeBrandEntries(
  brands: ThemeStyles["brands"]
): Array<[string, NonNullable<ThemeStyles["brands"]>[string]]> {
  if (!brands) return [];
  return Object.entries(brands).filter(([id]) => isSafeBrandId(id));
}

/** 生成全部品牌块；没有品牌时返回空串（调用方直接拼接即可）。 */
export function brandCssBlocks(brands: BrandCssInput[]): string {
  if (!brands.length) return "";

  return brands
    .filter(({ id }) => isSafeBrandId(id))
    .map(({ id, light, dark }) => {
      const selectors = brandSelectors(id);
      return [
        `\n/* brand: ${id} —— <html data-brand="${id}"> 激活；深色叠加 .dark */`,
        `${selectors.light} {\n${indent(light)}\n}`,
        `${selectors.dark} {\n${indent(dark)}\n}`,
      ].join("\n\n");
    })
    .join("\n");
}
