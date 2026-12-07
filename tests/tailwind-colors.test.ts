import assert from "node:assert/strict";
import { test } from "node:test";
import { TAILWIND_PALETTE, TAILWIND_SHADES } from "../utils/registry/tailwind-colors";

test("色板 25 个族：3 个特殊色 + 22 个色阶族", () => {
  const families = Object.keys(TAILWIND_PALETTE);
  assert.equal(families.length, 25);
  for (const special of ["white", "black", "transparent"]) {
    assert.ok(special in TAILWIND_PALETTE, special);
  }
});

test("每个色阶族完整覆盖 11 档，值为 oklch", () => {
  const specials = new Set(["white", "black", "transparent"]);
  for (const [name, shades] of Object.entries(TAILWIND_PALETTE)) {
    if (specials.has(name)) continue;
    assert.deepEqual(Object.keys(shades), TAILWIND_SHADES, name);
    for (const shade of TAILWIND_SHADES) {
      assert.match((shades as Record<string, string>)[shade] ?? "", /^oklch\(/, `${name}-${shade}`);
    }
  }
});

test("特殊色使用 DEFAULT，transparent 保持关键字", () => {
  assert.equal(TAILWIND_PALETTE.white.DEFAULT, "oklch(1 0 0)");
  assert.equal(TAILWIND_PALETTE.black.DEFAULT, "oklch(0 0 0)");
  assert.equal(TAILWIND_PALETTE.transparent.DEFAULT, "transparent");
  assert.deepEqual(TAILWIND_SHADES, [
    "50",
    "100",
    "200",
    "300",
    "400",
    "500",
    "600",
    "700",
    "800",
    "900",
    "950",
  ]);
});
