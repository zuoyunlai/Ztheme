import assert from "node:assert/strict";
import test from "node:test";

import type { ThemeStyles } from "../types/theme";
import type { StylesLike } from "../utils/contrast-check";
import { assembleAudit, badgeStateOf } from "../utils/theme-audit";
import { defaultPresets } from "../utils/theme-presets";
import { verifyTheme } from "../utils/theme-verified";

const SLUG = "modern-minimal";
const BASE = (defaultPresets as Record<string, { styles: ThemeStyles }>)[SLUG].styles;

function withLight(patch: Record<string, string>): ThemeStyles {
  return { ...BASE, light: { ...BASE.light, ...patch } };
}

test("verified 与 verifyTheme 完全一致", () => {
  const styles = withLight({});
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles });
  const verification = verifyTheme(SLUG, report.label, styles);

  assert.equal(report.verified, verification.ok);
  assert.equal(report.contrast.ok, verification.contrast.ok);
  assert.equal(report.rules.ok, verification.rules.ok);
});

test("规则失败集合与 verifyTheme 的 failed 一致", () => {
  const styles = withLight({});
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles });
  const failed = report.rules.results.filter((item) => !item.ok).map((item) => item.about);
  assert.deepEqual(failed, verifyTheme(SLUG, report.label, styles).rules.failed);
});

test("三态映射：通过 / 无法判定 / 失败", () => {
  assert.equal(badgeStateOf(true, 3), "verified");
  assert.equal(badgeStateOf(false, 1), "unverified");
  assert.equal(badgeStateOf(false, 0), "failing");
  // 有已知失败时不能被 unknown 降级成「未验证」
  assert.equal(badgeStateOf(false, 1, 2), "failing");
  assert.equal(badgeStateOf(false, 0, 1), "failing");
});

test("对比度失败给出 failing，默认配对覆盖 light 与 dark", () => {
  const report = assembleAudit({
    slug: SLUG,
    origin: "测试",
    source: "derived",
    styles: withLight({ primary: "#ffffff", "primary-foreground": "#ffffff" }),
  });
  assert.equal(report.verified, false);
  assert.equal(report.badgeState, "failing");
  assert.ok(report.contrast.fails.some((item) => item.startsWith("light primary/primary-foreground")));
  assert.ok(report.contrast.items.some((item) => item.scope === "dark"));
});

test("无法解析的颜色给出 unverified，而不是 failing", () => {
  const report = assembleAudit({
    slug: SLUG,
    origin: "测试",
    source: "derived",
    styles: withLight({ primary: "color-mix(in oklch, red, blue)" }),
  });
  assert.equal(report.verified, false);
  assert.ok(report.contrast.unknown.length > 0);
  assert.equal(report.badgeState, "unverified");
});

test("品牌按 id 字典序排在 light / dark 之后", () => {
  const styles: StylesLike = {
    ...BASE,
    brands: {
      zeta: { light: { primary: "#111111", "primary-foreground": "#ffffff" } },
      acme: { light: { primary: "#222222", "primary-foreground": "#ffffff" } },
    },
  };
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "derived", styles });
  const brandScopes = Array.from(
    new Set(report.contrast.items.filter((item) => item.scope.startsWith("brand:")).map((item) => item.scope))
  );
  assert.deepEqual(brandScopes, [
    "brand:acme light",
    "brand:acme dark",
    "brand:zeta light",
    "brand:zeta dark",
  ]);
});

test("报告带契约来源与计算时间", () => {
  const report = assembleAudit({ slug: SLUG, origin: "测试", source: "curated", styles: withLight({}) });
  assert.ok(report.inputs.pairCount > 0);
  assert.ok(report.inputs.boundary > 0);
  assert.ok(Date.parse(report.inputs.computedAt) > 0);
  assert.equal(report.apca.advisory, true);
});
