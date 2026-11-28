import { renderThemeCard, type CardStyles } from "@/utils/theme-card";

/**
 * 导出「主题规格卡」（Markdown）。
 *
 * 与 /r/themes/<slug>/card 同一份渲染逻辑，但走本地状态：编辑器里改了还没保存的主题也能导出，
 * 不必先把草稿发布上线。规则一律标 derived——未保存的主题没有人工规则可引。
 */

export function themeCardFilename(slug?: string | null, now: Date = new Date()): string {
  const safe = slug && /^[a-z0-9-]+$/.test(slug) ? slug : "custom";
  return "ztheme-card-" + safe + "-" + now.toISOString().slice(0, 10) + ".md";
}

export function buildThemeCardMarkdown(input: { slug?: string | null; label?: string; styles: CardStyles }): string {
  const slug = input.slug && input.slug.trim() ? input.slug.trim() : "custom";
  return renderThemeCard({
    slug,
    label: input.label && input.label.trim() ? input.label : slug,
    origin: "编辑器当前状态",
    styles: input.styles,
    source: "derived",
  });
}

/** 触发下载。没有 DOM（测试 / SSR）时返回 false，不抛异常。 */
export function downloadTextFile(filename: string, text: string): boolean {
  if (typeof document === "undefined") return false;
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}
