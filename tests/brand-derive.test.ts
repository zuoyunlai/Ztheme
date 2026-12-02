import assert from "node:assert/strict";
import test from "node:test";

import {
  buildBrandDeriveInput,
  finalizeBrandSuggestion,
} from "../utils/ai/brand-derive";
import { defaultThemeState } from "../config/theme";

test("品牌推导输入只带颜色与目标描述", () => {
  const base = {
    light: { ...defaultThemeState.styles.light, primary: "#3b82f6", radius: "0.5rem" },
    dark: { ...defaultThemeState.styles.dark, primary: "#60a5fa" },
  };
  const input = buildBrandDeriveInput(base, "更暖的橙色");
  assert.equal(input.base.light.primary, "#3b82f6");
  assert.ok(!("radius" in input.base.light));
  assert.equal(input.goal, "更暖的橙色");
});

test("品牌推导结果只留合法颜色键，非法值被丢弃", () => {
  const result = finalizeBrandSuggestion(
    { primary: "#ea580c", "primary-foreground": "#ffffff", radius: "1rem" },
    { primary: "not-a-color", "primary-foreground": "#fefefe" }
  );

  assert.deepEqual(Object.keys(result.light).sort(), ["primary", "primary-foreground"]);
  assert.equal(result.light.primary, "#ea580c");
  assert.ok(!("radius" in result.light));
  assert.ok(!("primary" in result.dark));
  assert.equal(result.dark["primary-foreground"], "#fefefe");
});
