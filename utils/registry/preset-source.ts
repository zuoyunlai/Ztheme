import type { ThemeStyles } from "@/types/theme";
import { resolveBuiltInPreset } from "@/utils/theme-preset-defaults";

/**
 * 内置预设的 registry 产物源数据（唯一取法）。
 *
 * 取数统一走 resolveBuiltInPreset：合并默认值与展示名都在那里一次算好；
 * 静态生成脚本、动态路由与导出脚本都从这里取，避免出现
 * 「静态产物 name = slug、动态端点 name = label」这类分叉。
 */
export type PresetRegistrySource = {
  /** registry item 的 name：一律用 slug，与 registry.json / export-presets 一致 */
  slug: string;
  /** 面向人/agent 的展示名：中文主名优先，回落英文 label / slug */
  displayName: string;
  styles: ThemeStyles;
};

export function getPresetRegistrySource(slug: string): PresetRegistrySource {
  const preset = resolveBuiltInPreset(slug);
  if (!preset) throw new Error("未知预设：" + slug);
  return {
    slug,
    displayName: preset.displayName,
    styles: preset.styles,
  };
}
