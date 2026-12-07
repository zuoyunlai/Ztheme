import assert from "node:assert/strict";
import test from "node:test";

import { defaultThemeState } from "../config/theme";
import type { ThemeEditorState } from "../types/editor";
import { getAppliedThemeFont } from "../utils/theme-fonts";

/**
 * 面板要显示「当前真正生效的字体」：从 font-* 栈里取首个家族，
 * 跳过系统栈（system-ui 这类没有可展示/可回填的名字）。
 * 解析正本是 utils/fonts 的 extractFontFamily，这里只验证按 currentMode 取值。
 */

function stateWith(light: Record<string, string>, dark: Record<string, string> = {}): ThemeEditorState {
  return {
    styles: {
      ...structuredClone(defaultThemeState.styles),
      light: { ...defaultThemeState.styles.light, ...light },
      dark: { ...defaultThemeState.styles.dark, ...dark },
    },
    currentMode: "light",
  } as unknown as ThemeEditorState;
}

test("按 currentMode 取对应模式的字体栈", () => {
  const state = stateWith({ "font-sans": "Inter, sans-serif" }, { "font-sans": "Lora, serif" });
  assert.equal(getAppliedThemeFont(state, "font-sans"), "Inter");

  const darkState = { ...state, currentMode: "dark" } as ThemeEditorState;
  assert.equal(getAppliedThemeFont(darkState, "font-sans"), "Lora");
});

test("引号（单/双）被剥掉，只留家族名", () => {
  assert.equal(
    getAppliedThemeFont(stateWith({ "font-mono": "'Fira Code', monospace" }), "font-mono"),
    "Fira Code"
  );
  assert.equal(
    getAppliedThemeFont(stateWith({ "font-serif": '"Noto Sans SC", serif' }), "font-serif"),
    "Noto Sans SC"
  );
});

test("系统字体栈返回 null（面板不展示内部系统名）", () => {
  assert.equal(
    getAppliedThemeFont(stateWith({ "font-sans": "system-ui, -apple-system, sans-serif" }), "font-sans"),
    null
  );
});

test("空值与空白返回 null", () => {
  assert.equal(getAppliedThemeFont(stateWith({ "font-sans": "" }), "font-sans"), null);
  assert.equal(getAppliedThemeFont(stateWith({ "font-sans": "   " }), "font-sans"), null);
});

test("默认主题的 font-sans 解析为 null（占位/变量形式，不是可展示家族）", () => {
  const state = {
    styles: structuredClone(defaultThemeState.styles),
    currentMode: "light",
  } as unknown as ThemeEditorState;
  assert.equal(getAppliedThemeFont(state, "font-sans"), null);
});
