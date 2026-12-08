import assert from "node:assert/strict";
import { test } from "node:test";
import { FIGMA_CONSTANTS } from "../lib/figma-constants";

test("对外链接均为 https，页面可见价与结构化数据共用整数价格", () => {
  assert.match(FIGMA_CONSTANTS.shadcncraftUrl, /^https:\/\//);
  assert.match(FIGMA_CONSTANTS.previewUrl, /^https:\/\//);
  assert.ok(Number.isInteger(FIGMA_CONSTANTS.priceCny) && FIGMA_CONSTANTS.priceCny > 0);
});

test("设计师卡片 5 位，头像路径与首字母兜底齐全且互不重复", () => {
  assert.equal(FIGMA_CONSTANTS.designers.length, 5);
  const fallbacks = FIGMA_CONSTANTS.designers.map((designer) => designer.fallback);
  assert.equal(new Set(fallbacks).size, fallbacks.length);
  for (const designer of FIGMA_CONSTANTS.designers) {
    assert.match(designer.avatar, /^\/figma-onboarding\/avatar-\d+\.png$/);
    assert.ok(designer.fallback.length > 0);
    assert.ok(designer.name.length > 0);
  }
});

test("三步引导与功能清单文案完整", () => {
  assert.deepEqual(
    FIGMA_CONSTANTS.steps.map((step) => step.step),
    ["第 1 步", "第 2 步", "第 3 步"]
  );
  for (const step of FIGMA_CONSTANTS.steps) {
    assert.ok(step.title.length > 0);
    assert.ok(step.description.length > 0);
  }
  assert.ok(FIGMA_CONSTANTS.features.length > 0);
  assert.ok(FIGMA_CONSTANTS.features.every((feature) => feature.trim().length > 0));
});
