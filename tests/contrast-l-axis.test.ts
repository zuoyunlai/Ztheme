import assert from "node:assert/strict";
import { test } from "node:test";
import { walkLightness } from "../utils/contrast-l-axis";

const fmt = (color: { l: number }) => `l=${color.l.toFixed(3)}`;
const ratioFromL = (formatted: string) => Number.parseFloat(formatted.slice(2));

const BASE = {
  fg: "oklch(0.5 0 0)",
  bg: "oklch(1 0 0)",
  lo: 0,
  hi: 1,
  step: 0.1,
  maxShift: 1,
  format: fmt,
  ratio: (formatted: string) => ratioFromL(formatted),
};

test("沿方向推进，返回首个达标候选", () => {
  assert.equal(
    walkLightness({ ...BASE, target: 0.7, direction: 1 }),
    "l=0.700"
  );
});

test("位移上限内不达标返回 null", () => {
  assert.equal(
    walkLightness({ ...BASE, target: 0.9, direction: -1, maxShift: 0.2 }),
    null
  );
});

test("前景无法解析为颜色时返回 null", () => {
  assert.equal(
    walkLightness({ ...BASE, fg: "not-a-color", target: 0.5, direction: 1 }),
    null
  );
});

test("亮度钳制在 hi 端点", () => {
  assert.equal(
    walkLightness({
      ...BASE,
      fg: "oklch(0.95 0 0)",
      target: 0.99,
      direction: 1,
      step: 0.1,
      maxShift: 0.3,
    }),
    "l=1.000"
  );
});

test("format 返回 undefined 的步被跳过，不影响后续搜索", () => {
  assert.equal(
    walkLightness({
      ...BASE,
      target: 0.5,
      direction: 1,
      format: (color) => (color.l >= 0.6 ? fmt(color) : undefined),
    }),
    "l=0.600"
  );
});

test("reverseAtEdge：触边失败后反向再试一次，未开启则返回 null", () => {
  const edgeCase = {
    ...BASE,
    fg: "oklch(1 0 0)",
    target: 0.95,
    direction: 1 as const,
    step: 0.2,
    // 把「贴边」本身判为不达标，只有反向候选达标
    ratio: (formatted: string) => (formatted === "l=1.000" ? 0.1 : 0.96),
  };
  assert.equal(
    walkLightness({ ...edgeCase, reverseAtEdge: true }),
    "l=0.800"
  );
  assert.equal(walkLightness(edgeCase), null);
});
