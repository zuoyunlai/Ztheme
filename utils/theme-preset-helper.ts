import { defaultThemeState } from "../config/theme";
import type { ThemeStyles } from "../types/theme";
import { useThemePresetStore } from "../store/theme-preset-store";
import { mergePresetWithDefaults } from "./theme-preset-defaults";

export { getBuiltInThemeStyles } from "./theme-preset-defaults";

/**
 * 读取当前 store 里的预设（含用户保存的主题）并补默认值。
 * 只在客户端使用；服务端/脚本请用 theme-preset-defaults 的 getBuiltInThemeStyles。
 */
export function getPresetThemeStyles(name: string): ThemeStyles {
  if (name === "default") {
    return defaultThemeState.styles;
  }

  const store = useThemePresetStore.getState();
  const preset = store.getPreset(name);
  if (!preset) {
    return defaultThemeState.styles;
  }

  return mergePresetWithDefaults(preset.styles);
}
