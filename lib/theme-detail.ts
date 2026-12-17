import { getPublicTheme, getViewableTheme } from "@/lib/theme-visibility";
import { isThemeNotFound } from "@/lib/error-identity";
import { resolvePresetTheme } from "@/lib/preset-theme";
import { normalizeThemeId } from "@/lib/theme-path";
import type { Theme } from "@/types/theme";

export interface LoadedThemeDetail {
  theme: Theme;
  isPreset: boolean;
  /** 公开可读（内置预设或已发布社区主题）；本人私有草稿为 false。 */
  isPublic: boolean;
}

/**
 * 主题详情页 / 审计页 / a11y 页 / OG 图共用的取数入口。
 *
 * 口径：内置预设优先（按 slug 现场构造，不进库），再查已发布社区主题；
 * 需要允许本人草稿时再回退 getViewableTheme。未找到折成 null，数据库错误继续抛出。
 */
export async function loadThemeDetail(
  rawId: string,
  options: { allowPrivate?: boolean } = {}
): Promise<LoadedThemeDetail | null> {
  const preset = resolvePresetTheme(rawId);
  if (preset) {
    const epoch = new Date(0);
    return {
      theme: {
        id: preset.id,
        userId: "preset",
        name: preset.name,
        styles: preset.styles,
        createdAt: epoch,
        updatedAt: epoch,
      },
      isPreset: true,
      isPublic: true,
    };
  }

  const slug = normalizeThemeId(rawId);
  try {
    const theme = await getPublicTheme(slug);
    return { theme, isPreset: false, isPublic: true };
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
  }

  if (!options.allowPrivate) return null;

  try {
    const theme = await getViewableTheme(slug);
    return { theme, isPreset: false, isPublic: false };
  } catch (error) {
    if (isThemeNotFound(error)) return null;
    throw error;
  }
}
