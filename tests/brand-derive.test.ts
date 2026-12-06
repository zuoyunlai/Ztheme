import assert from "node:assert/strict";
import test from "node:test";

import { buildBrandDeriveInput, finalizeBrandSuggestion } from "../utils/ai/brand-derive";
import { defaultThemeState } from "../config/theme";
import { contrastRatio } from "../utils/contrast-check";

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
  // 修复只动这一对里的颜色：可能推白字，也可能在白色推不动时改按钮底色。
  // 断言“至少动了一侧且修完达标”，不钉死具体是哪一侧。
  assert.ok(
    result.light.primary !== "#ea580c" || result.light["primary-foreground"] !== "#ffffff",
    "不达标的一对必须被修过"
  );
  const fixed = contrastRatio(result.light.primary as string, result.light["primary-foreground"] as string);
  assert.ok(fixed !== null && fixed >= 4.5, "修完应达标：" + String(fixed));
  assert.ok(!("radius" in result.light));
  assert.ok(!("primary" in result.dark));
  assert.equal(typeof result.dark["primary-foreground"], "string");
});
