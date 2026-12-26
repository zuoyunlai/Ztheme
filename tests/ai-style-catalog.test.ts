import assert from "node:assert/strict";
import test from "node:test";

import {
  AI_STYLES,
  AI_STYLE_CATEGORIES,
  QUICK_STYLE_IDS,
  QUICK_STYLES,
} from "../utils/ai/styles";
import { PROMPTS, VARIANT_PROMPTS } from "../utils/ai/prompts";

test("风格库：20 套，id 唯一，分类覆盖四类", () => {
  assert.equal(AI_STYLES.length, 20);
  assert.equal(new Set(AI_STYLES.map((style) => style.id)).size, AI_STYLES.length);
  assert.deepEqual(
    new Set(AI_STYLES.map((style) => style.category)),
    new Set(AI_STYLE_CATEGORIES.map((category) => category.id))
  );
  for (const category of AI_STYLE_CATEGORIES) {
    assert.ok(
      AI_STYLES.some((style) => style.category === category.id),
      category.id + " 分类没有风格"
    );
  }
});

test("风格库：每套都有可用的中文定位与 token 约束 prompt", () => {
  const TOKENS = ["background", "card", "popover", "muted", "primary", "border", "radius", "shadow"];
  for (const style of AI_STYLES) {
    assert.ok(style.label.trim(), style.id + " 缺 label");
    assert.ok(style.summary.trim(), style.id + " 缺 summary");
    assert.ok(style.prompt.length >= 40, style.id + " prompt 太短");
    const hits = TOKENS.filter((token) => style.prompt.toLowerCase().includes(token));
    assert.ok(hits.length >= 2, style.id + " prompt 没有写到 token 约束：" + style.prompt);
  }
});

test("快捷风格仍是 3 个，且 PROMPTS 保持原有 key", () => {
  assert.deepEqual(QUICK_STYLE_IDS, ["flat", "minimal", "brutalist"]);
  assert.deepEqual(
    QUICK_STYLES.map((style) => style.id),
    ["flat", "minimal", "brutalist"]
  );
  assert.deepEqual(Object.keys(PROMPTS), ["flatDesign", "minimalStyle", "brutalist"]);
  for (const item of Object.values(PROMPTS)) {
    assert.ok(item.label && item.prompt);
  }
  assert.equal(VARIANT_PROMPTS.length, 3);
});

test("风格库：每套都显式约束 border-width（0–4px），硬边风格用 2–3px", () => {
  const BOLD = new Set(["bauhaus", "brutalist", "comic", "pop-art", "pixel-art"]);
  for (const style of AI_STYLES) {
    const match = style.prompt.match(/border-width['"]?\s*(?:设为|to)\s*['"]?([\d.]+)px/i);
    assert.ok(match, style.id + " prompt 未写 border-width");
    const px = Number(match[1]);
    assert.ok(px >= 0 && px <= 4, style.id + " border-width 超出 0–4px：" + px);
    if (BOLD.has(style.id)) {
      assert.ok(px >= 2 && px <= 4, style.id + " 是硬边风格，border-width 应 ≥2px：" + px);
    } else {
      assert.equal(px, 1, style.id + " 非硬边风格应保持 1px 细线：" + px);
    }
  }
});
