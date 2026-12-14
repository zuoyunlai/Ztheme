import assert from "node:assert/strict";
import test from "node:test";

import { describeContrastRepair, repairThemeContrast } from "../utils/ai/contrast-repair";
import { contrastRatio, summarizeThemeContrast } from "../utils/contrast-check";
import type { ThemeStyles } from "../types/theme";
import { diffThemeVersions } from "../utils/theme-token-diff";

function baseStyles(): ThemeStyles {
  return {
    light: {
      background: "#ffffff",
      foreground: "#111111",
      card: "#ffffff",
      "card-foreground": "#111111",
      popover: "#ffffff",
      "popover-foreground": "#111111",
      primary: "#cccccc",
      "primary-foreground": "#ffffff", // 1.61:1，正是 AI 常交出来的东西
      secondary: "#f5f5f5",
      "secondary-foreground": "#111111",
      muted: "#f5f5f5",
      "muted-foreground": "#555555",
    },
    dark: {
      background: "#111111",
      foreground: "#ffffff",
      card: "#111111",
      "card-foreground": "#ffffff",
      popover: "#111111",
      "popover-foreground": "#ffffff",
      primary: "#d4d4d4",
      "primary-foreground": "#111111",
      secondary: "#222222",
      "secondary-foreground": "#ffffff",
      muted: "#222222",
      "muted-foreground": "#a3a3a3",
    },
  } as unknown as ThemeStyles;
}

test("1.61 的配对会被自动修到阈值以上，其余令牌不动", () => {
  const before = baseStyles();
  const result = repairThemeContrast(before);

  const pairRepairs = result.repairs.filter((r) => r.pair === "primary-foreground/primary");
  assert.ok(pairRepairs.length >= 1, "应修 primary-foreground/primary");

  const after = result.styles as unknown as Record<string, Record<string, string>>;
  const light = after.light!;
  const ratio = contrastRatio(light.primary, light["primary-foreground"]);
  assert.ok(ratio !== null && ratio >= 3, "primary-foreground/primary 应 >= 3，实得 " + ratio);

  // 令牌级 diff 只应包含被判定不合格的那一对
  const diff = diffThemeVersions(
    { name: "before", styles: before },
    { name: "after", styles: result.styles }
  );
  const touched = new Set(diff.changes.map((c) => c.scope + " " + c.token));
  for (const item of touched) {
    assert.ok(
      item.endsWith("primary-foreground") || item.endsWith("primary"),
      "不应改到无关令牌：" + item
    );
  }
  assert.ok(touched.size > 0, "至少改了一个令牌");
});

test("已经是达标的配色不会被改动", () => {
  const ok = baseStyles();
  (ok.light as unknown as Record<string, string>).primary = "#111111";
  (ok.light as unknown as Record<string, string>)["primary-foreground"] = "#ffffff";
  const result = repairThemeContrast(ok);
  assert.equal(result.repairs.length, 0);
  assert.equal(result.remaining.length, 0);
  assert.equal(describeContrastRepair(result), null);
});

test("推不动时如实报 remaining，不谎称已达标", () => {
  const stuck = baseStyles();
  const light = stuck.light as unknown as Record<string, string>;
  light.primary = "#7f7f7f";
  light["primary-foreground"] = "#808080"; // 约 1.0，推 L 也够不到 3
  const result = repairThemeContrast(stuck);
  assert.ok(result.repairs.length + result.remaining.length > 0, "要么修要么报，不能静默");
  if (result.remaining.length) {
    assert.ok(result.remaining[0]!.includes("/"), "remaining 要指名配对");
  }
});

test("品牌集也参与修复", () => {
  const styles = baseStyles();
  (styles as unknown as Record<string, unknown>).brands = {
    acme: {
      light: { primary: "#cccccc", "primary-foreground": "#ffffff" },
      dark: {},
    },
  };
  const result = repairThemeContrast(styles);
  const brandFixes = result.repairs.filter((r) => r.scope.startsWith("brand:acme"));
  assert.ok(brandFixes.length >= 1, "品牌集的不达标配对也要修");
});

test("规则边缘的 secondary 配对（4.22）也能修到通过全量对比度", () => {
  const styles = baseStyles();
  const light = styles.light as unknown as Record<string, string>;
  light.secondary = "#2f7c64";
  light["secondary-foreground"] = "#acfcdc"; // 4.23:1，AI 常交出的临界值
  const result = repairThemeContrast(styles);
  const summary = summarizeThemeContrast(result.styles);
  assert.deepEqual(summary.fails, []);
  assert.deepEqual(result.remaining, []);
});

test("muted-foreground 同时压在多个背景上时一次修到全部通过", () => {
  const styles = baseStyles();
  const light = styles.light as unknown as Record<string, string>;
  light.background = "#ffffff";
  light.card = "#fdfaf5";
  light.popover = "#f3f0ea";
  light.muted = "#ece7dd";
  light["muted-foreground"] = "#9a9a9a";
  const result = repairThemeContrast(styles);
  const summary = summarizeThemeContrast(result.styles);
  assert.deepEqual(summary.fails, []);
  assert.deepEqual(result.remaining, []);
});

test("primary 同时参与两对配对时不会互相抵消", () => {
  const styles = baseStyles();
  const light = styles.light as unknown as Record<string, string>;
  light.background = "#fdf6e3";
  light.primary = "#b5179e";
  light["primary-foreground"] = "#ffffff";
  const result = repairThemeContrast(styles);
  const summary = summarizeThemeContrast(result.styles);
  assert.deepEqual(summary.fails, []);
  assert.deepEqual(result.remaining, []);
});
