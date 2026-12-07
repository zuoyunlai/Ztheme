import assert from "node:assert/strict";
import { test } from "node:test";

import { evaluateThemeContrastDetailed } from "../utils/contrast-check";
import { evaluateAdvisoryPair } from "../utils/contrast-nontext";
import { contrastTierOf, isVerifiedTier } from "../utils/preset-rules";
import type { AdvisoryPair } from "../utils/preset-rules";

test("分档：按阈值推断 text / control，pairTier 显式覆盖优先", () => {
  assert.equal(contrastTierOf("background", "foreground", 4.5), "text");
  assert.equal(contrastTierOf("primary", "primary-foreground", 3), "control");
  // 契约里的真实配对覆盖
  assert.equal(contrastTierOf("muted-foreground", "muted", 4.5), "text");
  assert.equal(contrastTierOf("sidebar-primary-foreground", "sidebar-primary", 4.5), "text");
});

test("分档：nontext 不计入 verified，text / control 计入", () => {
  assert.equal(isVerifiedTier("text"), true);
  assert.equal(isVerifiedTier("control"), true);
  assert.equal(isVerifiedTier("nontext"), false);
});

test("byTier：正文级与控件级的失败分桶，不混在一起", () => {
  const pairs: [string, string, number][] = [
    ["background", "foreground", 4.5],
    ["primary", "primary-foreground", 3],
  ];
  const { report, items, byTier } = evaluateThemeContrastDetailed(
    {
      light: {
        background: "#ffffff",
        foreground: "#f0f0f0", // 1.16 → 正文级 fail
        primary: "#777777",
        "primary-foreground": "#888888", // 1.24 → 控件级 fail（低于边界）
      },
    },
    pairs
  );

  assert.equal(report.fails.length, 2, "三桶仍然把两条都算作失败");
  assert.equal(byTier.text.fails.length, 1);
  assert.equal(byTier.control.fails.length, 1);
  assert.match(byTier.text.fails[0]!, /background\/foreground/);
  assert.match(byTier.control.fails[0]!, /primary\/primary-foreground/);
  assert.equal(items.find((i) => i.fg === "background")?.tier, "text");
  assert.equal(items.find((i) => i.fg === "primary")?.tier, "control");
});

test("byTier：通过的配对不进任何桶", () => {
  const { report, byTier } = evaluateThemeContrastDetailed(
    { light: { background: "#ffffff", foreground: "#000000" } },
    [["background", "foreground", 4.5]]
  );
  assert.equal(report.fails.length, 0);
  assert.equal(byTier.text.fails.length, 0);
  assert.equal(byTier.text.unknown.length, 0);
});

const advisory: AdvisoryPair = {
  id: "input-boundary",
  tier: "nontext",
  any: [
    ["input", "background", 3],
    ["border", "background", 3],
  ],
};

test("advisory 或逻辑：填充达标即通过，边框缺省不算失败", () => {
  const item = evaluateAdvisoryPair("light", { input: "#000000", background: "#ffffff" }, advisory);
  assert.equal(item.outcome, "pass");
  assert.match(item.detail, /input\/background/);
});

test("advisory 或逻辑：填充不达标但边框达标，也算通过", () => {
  const item = evaluateAdvisoryPair(
    "light",
    { input: "#dddddd", border: "#000000", background: "#ffffff" },
    advisory
  );
  assert.equal(item.outcome, "pass");
  assert.match(item.detail, /border\/background/);
});

test("advisory：两项都不达标是 fail，并给出最接近的一条", () => {
  const item = evaluateAdvisoryPair(
    "light",
    { input: "#ececec", border: "#e0e0e0", background: "#ffffff" },
    advisory
  );
  assert.equal(item.outcome, "fail");
  assert.equal(item.ratio !== null, true);
  assert.match(item.detail, /< 3/);
});

test("advisory：整档都没声明这对令牌是 skip，不是 fail", () => {
  const item = evaluateAdvisoryPair("light", { card: "#ffffff" }, advisory);
  assert.equal(item.outcome, "skip");
});

test("advisory：声明了但算不出来是 unknown，不是 fail 也不是 pass", () => {
  const item = evaluateAdvisoryPair(
    "light",
    { input: "color-mix(in oklch, red, blue)", background: "#ffffff" },
    advisory
  );
  assert.equal(item.outcome, "unknown");
  assert.ok(item.detail.length > 0);
});
