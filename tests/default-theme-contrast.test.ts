import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultThemeState } from "../config/theme";
import { summarizeThemeContrast } from "../utils/contrast-check";
import { PRESET_CHECKS, contrastTierOf } from "../utils/preset-rules";

/**
 * 站点自己的默认主题必须过自己的契约。
 *
 * 背景（2026-12-04）：契约从 5 组扩到 11 组后，默认主题的
 * `muted-foreground/muted`（4.34）与 `dark destructive-foreground/destructive`（2.75）
 * 当场不达标——公共 API 写自己的默认配色会被 422。这条测试就是为了让这种
 * 「契约比默认值还严」的错位不会再悄悄发生。
 */
test("默认主题过 11 组契约：每个维度的失败都要显示具体配对", () => {
  const summary = summarizeThemeContrast(defaultThemeState.styles);
  const failure = summary.fails.join("；");
  assert.deepEqual(summary.fails, [], "默认主题不应有对比度失败：" + failure);
  assert.deepEqual(summary.unknown, [], "默认主题不应有无法判定的配对");
  assert.equal(summary.judged.light, PRESET_CHECKS.pairs.length, "light 的每个配对都该被判定");
  assert.equal(summary.judged.dark, PRESET_CHECKS.pairs.length, "dark 的每个配对都该被判定");
});

test("默认主题的配对分档与契约一致", () => {
  for (const [fg, bg, min] of PRESET_CHECKS.pairs) {
    const tier = contrastTierOf(fg, bg, min);
    assert.ok(tier === "text" || tier === "control", fg + "/" + bg + " 不应落在 nontext 档");
    assert.equal(min, PRESET_CHECKS.tiers?.[tier]?.min, fg + "/" + bg + " 的阈值要与 tier 一致");
  }
});
