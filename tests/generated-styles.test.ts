import assert from "node:assert/strict";
import test from "node:test";

import { defaultThemeState } from "../config/theme";
import { sanitizeModelStyles, sanitizeStreamingStyles } from "../lib/ai/generated-styles";

test("流式分片：非法颜色回退默认值，声明逃逸值被清掉", () => {
  const result = sanitizeStreamingStyles({
    light: {
      primary: "oklch(0.5 0.1 200)",
      background: "not-a-color",
      "font-sans": "Arial; } body{display:none",
    },
    dark: {},
  });

  assert.ok(result);
  // 合法值保留，且不把整套默认主题塞进分片
  assert.equal(result.light?.primary, "oklch(0.5 0.1 200)");
  assert.equal(result.light?.background, defaultThemeState.styles.light.background);
  assert.equal(result.light?.["font-sans"], defaultThemeState.styles.light["font-sans"]);
  assert.equal(result.light?.card, undefined);
  assert.equal(result.light?.["shadow-blur"], undefined);
  // 任何分片里都不应残留可逃出 CSS 声明的字符
  for (const value of Object.values(result.light ?? {})) {
    if (typeof value !== "string") continue;
    assert.equal(/[;{}]/.test(value), false, `分片值不应含逃逸字符：${value}`);
  }
});

test("流式分片：非对象 / 缺少 light 与 dark 时不下发", () => {
  assert.equal(sanitizeStreamingStyles(null), null);
  assert.equal(sanitizeStreamingStyles("text"), null);
  assert.equal(sanitizeStreamingStyles([]), null);
  assert.equal(sanitizeStreamingStyles({ foo: 1 }), null);
  assert.equal(sanitizeStreamingStyles({ light: "oops", dark: 42 }), null);
});

test("最终结果清洗仍补齐默认集", () => {
  const result = sanitizeModelStyles({
    light: { primary: "oklch(0.5 0.1 200)" },
    dark: {},
  } as Parameters<typeof sanitizeModelStyles>[0]);
  assert.equal(result.light.primary, "oklch(0.5 0.1 200)");
  assert.equal(result.light.background, defaultThemeState.styles.light.background);
  assert.equal(result.dark.background, defaultThemeState.styles.dark.background);
});
