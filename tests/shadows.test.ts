import assert from "node:assert/strict";
import { test } from "node:test";
import type { ThemeEditorState } from "../types/editor";
import { getShadowMap } from "../utils/shadows";

function stateWith(overrides: Record<string, string>, mode: "light" | "dark" = "light") {  return {
    currentMode: mode,
    styles: { light: overrides, dark: overrides },
  } as unknown as ThemeEditorState;
}

const BASE = {
  "shadow-color": "hsl(210 20% 10%)",
  "shadow-offset-x": "0px",
  "shadow-offset-y": "1px",
  "shadow-blur": "2px",
  "shadow-spread": "0px",
  "shadow-opacity": "0.1",
};

test("输出全部 8 个阴影令牌", () => {
  const map = getShadowMap(stateWith(BASE));
  assert.deepEqual(Object.keys(map).sort(), [
    "shadow",
    "shadow-2xl",
    "shadow-2xs",
    "shadow-lg",
    "shadow-md",
    "shadow-sm",
    "shadow-xl",
    "shadow-xs",
  ]);
});

test("单层阴影按基础变量与 0.5 倍不透明度输出", () => {
  const map = getShadowMap(stateWith(BASE));
  assert.equal(map["shadow-2xs"], "0px 1px 2px 0px hsl(210 20% 10% / 0.05)");
  assert.equal(map["shadow-xs"], map["shadow-2xs"]);
});

test("双层阴影第二层用固定偏移/模糊、扩展减 1px", () => {
  const map = getShadowMap(stateWith(BASE));
  assert.equal(
    map["shadow-sm"],
    "0px 1px 2px 0px hsl(210 20% 10% / 0.10), 0px 1px 2px -1px hsl(210 20% 10% / 0.10)"
  );
  assert.equal(
    map["shadow-md"],
    "0px 1px 2px 0px hsl(210 20% 10% / 0.10), 0px 2px 4px -1px hsl(210 20% 10% / 0.10)"
  );
});

test("2xl 按 2.5 倍不透明度，负扩展参与第二层计算", () => {
  const map = getShadowMap(
    stateWith({ ...BASE, "shadow-spread": "-2px", "shadow-offset-x": "2px" })
  );
  assert.equal(map["shadow-2xl"], "2px 1px 2px -2px hsl(210 20% 10% / 0.25)");
  assert.ok(map["shadow-md"]?.endsWith("2px 2px 4px -3px hsl(210 20% 10% / 0.10)"));
});

test("暗色模式读暗色变量，未覆盖的键回落默认主题", () => {
  const map = getShadowMap(
    stateWith({ ...BASE, "shadow-offset-x": "5px" }, "dark")
  );
  assert.ok(map["shadow-lg"]?.startsWith("5px 1px 2px 0px "));
  const fallback = getShadowMap({
    currentMode: "dark",
    styles: { light: {}, dark: {} },
  } as unknown as ThemeEditorState);
  assert.equal(fallback["shadow-2xs"], "0 1px 3px 0px hsl(0 0% 0% / 0.05)");
});
