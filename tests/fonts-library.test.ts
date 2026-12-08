import assert from "node:assert/strict";
import { test } from "node:test";

import {
  FALLBACK_FONTS,
  FONT_CATEGORIES,
  SYSTEM_FONTS,
  SYSTEM_FONTS_FALLBACKS,
  buildFontFamily,
  extractFontFamily,
  isFontLoaded,
  waitForFont,
} from "../utils/fonts/index";

test("分类表覆盖五种字体类别，标签与回退非空", () => {
  assert.deepEqual(Object.keys(FONT_CATEGORIES).sort(), [
    "display",
    "handwriting",
    "monospace",
    "sans-serif",
    "serif",
  ]);
  for (const [category, meta] of Object.entries(FONT_CATEGORIES)) {
    assert.ok(meta.label.trim().length > 0, category);
    assert.ok(meta.fallback.trim().length > 0, category);
  }
});

test("兜底字体清单字段合法且家族不重复", () => {
  assert.ok(FALLBACK_FONTS.length > 0);
  const families = FALLBACK_FONTS.map((font) => font.family);
  assert.equal(new Set(families).size, families.length);

  for (const font of FALLBACK_FONTS) {
    assert.ok(font.family.trim().length > 0);
    assert.ok(font.category in FONT_CATEGORIES, `${font.family} 的分类不存在`);
    assert.equal(typeof font.variable, "boolean");
    assert.ok(font.variants.length > 0);
    for (const variant of font.variants) {
      assert.match(variant, /^\d+$/, `${font.family} 的字重必须是数字字符串`);
    }
  }
});

test("sans-serif 字体栈保留族名、UI 关键字与中文回退，抽象族只留一个在栈尾", () => {
  const stack = buildFontFamily("Inter", "sans-serif");
  const parts = stack.split(",").map((part) => part.trim());

  assert.equal(parts[0], "Inter");
  assert.ok(parts.includes("ui-sans-serif"));
  assert.ok(parts.includes('"Ztheme Han"'));
  assert.equal(parts.filter((part) => part === "sans-serif").length, 1);
  assert.equal(parts.at(-1), "sans-serif");
});

test("serif 走衬线中文回退链，monospace 与 display 不补 CJK 栈", () => {
  const serif = buildFontFamily("Lora", "serif");
  assert.ok(serif.startsWith("Lora, "));
  assert.ok(serif.includes('"Ztheme Han Serif"'));
  assert.ok(serif.endsWith("serif"));

  assert.equal(buildFontFamily("JetBrains Mono", "monospace"), "JetBrains Mono, ui-monospace, monospace");
  assert.equal(buildFontFamily("Lobster", "display"), "Lobster, ui-serif, serif");
  assert.equal(SYSTEM_FONTS_FALLBACKS.monospace, "ui-monospace, monospace");
});

test("CJK 家族使用自身的中文回退链", () => {
  const stack = buildFontFamily("Noto Sans SC", "sans-serif");
  assert.ok(stack.startsWith('"Noto Sans SC", '));
  assert.ok(stack.includes('"PingFang SC"'));
  assert.ok(stack.endsWith("sans-serif"));
});

test("extractFontFamily 取第一个具体家族并跳过系统关键字", () => {
  assert.equal(extractFontFamily("Inter, ui-sans-serif, sans-serif"), "Inter");
  assert.equal(extractFontFamily('"JetBrains Mono", monospace'), "JetBrains Mono");
  assert.equal(extractFontFamily("system-ui, sans-serif"), null);
  assert.equal(extractFontFamily("ui-sans-serif"), null);
  assert.equal(extractFontFamily(""), null);
  assert.ok(SYSTEM_FONTS.includes("sans-serif"));
});

test("无 DOM 环境中字体检测直接返回 false，不抛错", async () => {
  assert.equal(isFontLoaded("Inter"), false);
  assert.equal(await waitForFont("Inter", "400", 10), false);
});
