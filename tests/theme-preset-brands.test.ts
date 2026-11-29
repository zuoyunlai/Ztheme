import assert from "node:assert/strict";
import test from "node:test";

import { useThemePresetStore } from "../store/theme-preset-store";
import { getPresetThemeStyles } from "../utils/theme-preset-helper";
import type { ThemeStyles } from "../types/theme";

test("应用预设/已保存主题时保留多品牌 token 集", () => {
  const brands: NonNullable<ThemeStyles["brands"]> = {
    acme: {
      light: { primary: "oklch(0.5 0.1 20)" },
      dark: { primary: "oklch(0.8 0.1 20)" },
    },
  };

  useThemePresetStore.getState().registerPreset("branded-test", {
    label: "带品牌",
    styles: {
      light: {},
      dark: {},
      brands,
    },
  });

  try {
    const styles = getPresetThemeStyles("branded-test");
    assert.deepEqual(styles.brands, brands);
  } finally {
    useThemePresetStore.getState().unregisterPreset("branded-test");
  }
});
