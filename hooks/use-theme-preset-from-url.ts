import { useQueryState } from "nuqs";
import React from "react";
import { useEditorStore } from "@/store/editor-store";
import { useThemePresetStore } from "@/store/theme-preset-store";

export const useThemePresetFromUrl = () => {
  const [preset, setPreset] = useQueryState("theme");
  const applyThemePreset = useEditorStore((state) => state.applyThemePreset);
  const presets = useThemePresetStore((state) => state.presets);

  React.useEffect(() => {
    if (!preset) return;
    // 未知 id（拼错或过期链接）不能应用：getPresetThemeStyles 会退回 default，
    // 把用户未保存的草稿静默换掉。用户保存的预设是异步载入的，等它出现再应用。
    if (!presets[preset]) return;
    applyThemePreset(preset);
    void setPreset(null); // Remove the preset from URL
  }, [preset, presets, setPreset, applyThemePreset]);
};
