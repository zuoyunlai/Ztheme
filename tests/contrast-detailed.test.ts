import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateThemeContrast,
  evaluateThemeContrastDetailed,
  type ContrastPair,
  type StylesLike,
} from "../utils/contrast-check";

const PAIRS: ContrastPair[] = [
  ["background", "foreground", 4.5],
  ["primary", "primary-foreground", 3],
];
const BOUNDARY = 2.6;

test("detailed 与旧入口给出完全相同的三个桶", () => {
  const styles: StylesLike = {
    light: {
      background: "#ffffff",
      foreground: "#ffffff", // 1:1 → fail
      primary: "#888888",
      "primary-foreground": "#999999", // 约 1.13 → fail
    },
    dark: {
      background: "#111111",
      foreground: "#eeeeee",
      primary: "#3b82f6",
      "primary-foreground": "#ffffff",
    },
  };

  const legacy = evaluateThemeContrast(styles, PAIRS, BOUNDARY);
  const detailed = evaluateThemeContrastDetailed(styles, PAIRS, BOUNDARY);

  assert.deepEqual(detailed.report, legacy);
  assert.equal(detailed.items.filter((i) => i.outcome === "fail").length, legacy.fails.length);
  assert.equal(detailed.items.filter((i) => i.outcome === "warn").length, legacy.warns.length);
  assert.equal(detailed.items.filter((i) => i.outcome === "unknown").length, legacy.unknown.length);
});

test("桶里的字符串格式保持原样", () => {
  const styles: StylesLike = {
    light: {
      background: "#000000",
      foreground: "#111111",
      primary: "#ffffff",
      "primary-foreground": "#ffffff",
    },
  };
  const report = evaluateThemeContrast(styles, PAIRS, BOUNDARY);
  assert.ok(
    report.fails.some((item) =>
      /^light background\/foreground=\d+\.\d{2} < 4\.5（正文级）$/.test(item)
    )
  );
  assert.ok(
    report.fails.some((item) => /^light primary\/primary-foreground=\d+\.\d{2} < 3（控件级）$/.test(item))
  );
});

test("未声明的配对记为 skip，不污染三个桶", () => {
  const detailed = evaluateThemeContrastDetailed({ light: {} }, PAIRS, BOUNDARY);
  const lightItems = detailed.items.filter((item) => item.scope === "light");
  assert.equal(lightItems.length, 2);
  assert.ok(lightItems.every((item) => item.outcome === "skip"));
  assert.deepEqual(detailed.report, { fails: [], warns: [], unknown: [] });
});

test("半透明色进 unknown 并带原因", () => {
  const detailed = evaluateThemeContrastDetailed(
    { light: { background: "#ffffff", foreground: "rgba(0,0,0,0.5)" } },
    [["background", "foreground", 4.5]],
    BOUNDARY
  );
  assert.equal(detailed.items[0]!.outcome, "unknown");
  assert.equal(detailed.items[0]!.ratio, null);
  assert.match(String(detailed.items[0]!.reason), /半透明/);
  assert.equal(detailed.report.unknown.length, 1);
});

test("品牌集也产出明细", () => {
  const detailed = evaluateThemeContrastDetailed(
    {
      light: { background: "#ffffff", foreground: "#111111" },
      brands: {
        acme: { light: { background: "#111111", foreground: "#ffffff" } },
      },
    },
    PAIRS,
    BOUNDARY
  );
  const brandItems = detailed.items.filter((item) => item.scope === "brand:acme light");
  assert.equal(brandItems.length, 2);
  const bgPair = brandItems.find((item) => item.fg === "background");
  const primaryPair = brandItems.find((item) => item.fg === "primary");
  assert.equal(bgPair?.outcome, "pass");
  assert.equal(primaryPair?.outcome, "skip");
});
