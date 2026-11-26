import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import { themeToAndroidColors, themeToIosColors } from "../utils/platform-export";
import { defaultPresets } from "../utils/theme-presets";

const styles = (defaultPresets as Record<string, { styles: ThemeStyles }>)["soft-pop"].styles;
const input = { name: "Soft Pop", light: styles.light, dark: styles.dark };

test("iOS 导出带 theme 前缀且颜色全是 hex", () => {
  const swift = themeToIosColors(input);
  assert.ok(swift.includes("static let themePrimary"));
  assert.ok(!/UIColor\(hex: "(?!#[0-9a-f]{6}")/i.test(swift));
});

test("Android 导出带 ztheme_ 前缀且是合法 XML", () => {
  const xml = themeToAndroidColors(input, "light");
  assert.ok(xml.startsWith("<?xml"));
  assert.ok(xml.includes('<color name="ztheme_primary">'));
  assert.ok(xml.trimEnd().endsWith("</resources>"));
});

test("浅色与深色导出内容不同", () => {
  assert.notEqual(themeToAndroidColors(input, "light"), themeToAndroidColors(input, "dark"));
});
