import assert from "node:assert/strict";
import test from "node:test";

import { adjustBrandsByHsl, adjustColorByHsl } from "../utils/hsl-adjust";

test("色相旋转会改变颜色且仍是 hex", () => {
  const out = adjustColorByHsl("#4f46e5", 60, 1, 1);
  assert.match(out, /^#[0-9a-f]{6}$/i);
  assert.notEqual(out.toLowerCase(), "#4f46e5");
});

test("品牌集按同一组参数调整，且非颜色键保持原样", () => {
  const brands = {
    acme: { light: { primary: "#4f46e5", radius: "0.5rem" }, dark: { primary: "#111111" } },
  };
  const out = adjustBrandsByHsl(brands as never, {
    hueShift: 30,
    saturationScale: 1,
    lightnessScale: 1,
  });
  assert.ok(out?.acme, "品牌集不能丢");
  assert.match(out!.acme.light.primary as string, /^#[0-9a-f]{6}$/i);
  assert.equal(out!.acme.light.radius, "0.5rem");
});

test("没有品牌集时原样返回", () => {
  assert.equal(
    adjustBrandsByHsl(undefined, { hueShift: 1, saturationScale: 1, lightnessScale: 1 }),
    undefined
  );
});
