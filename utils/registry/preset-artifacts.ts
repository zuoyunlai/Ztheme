import type { V0RegistryPayload } from "./v0";
import { generateV0RegistryPayload } from "./v0";
import { getPresetRegistrySource } from "./preset-source";
import { generateThemeRegistryItemFromStyles } from "./themes";

/**
 * 内置预设的全部 registry 产物（静态脚本与动态端点共用的唯一构造器）。
 *
 * 约定：
 * - shadcn registry item 的 `name` 用 slug（shadcn add 的稳定标识）；
 * - v0 payload 的 `name` 用展示名（中文主名优先，与页面/索引一致）；
 * - 两者使用同一份合并默认值后的 styles。
 */
export function buildPresetRegistryArtifacts(slug: string) {
  const source = getPresetRegistrySource(slug);
  return {
    slug: source.slug,
    displayName: source.displayName,
    styles: source.styles,
    registryItem: generateThemeRegistryItemFromStyles(source.slug, source.styles),
    v0Payload: generateV0RegistryPayload(source.displayName, source.styles) as V0RegistryPayload,
  };
}
