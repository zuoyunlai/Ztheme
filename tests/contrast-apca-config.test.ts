import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultThemeState } from "../config/theme";
import {
  APCA_CONFIG,
  minLcForPair,
  summarizeThemeContrastApca,
} from "../utils/contrast-apca-config";

test("minLcForPair 按角色表解析，未登记配对回落到全局门槛", () => {
  assert.equal(APCA_CONFIG.minLc, 60);
  assert.equal(minLcForPair("foreground/background"), 60);
  assert.equal(minLcForPair("muted-foreground/muted"), 60);
  assert.equal(minLcForPair("primary-foreground/primary"), 55);
  assert.equal(minLcForPair("not-registered/pair"), APCA_CONFIG.minLc);
});

test("WCAG 放行但 APCA 正文级不足的配对会被报出", () => {
  const findings = summarizeThemeContrastApca({
    light: {},
    dark: { background: "#171717", foreground: "#a3a3a3" },
  });
  const hit = findings.find(
    (finding) => finding.mode === "dark" && finding.pair === "foreground/background"
  );
  assert.ok(hit);
  assert.ok(hit.wcag >= 4.5);
  assert.ok(hit.lc < 60);
});

test("WCAG 本身不达标的配对不进入结果", () => {
  const findings = summarizeThemeContrastApca({
    light: { background: "#000000", foreground: "#000000" },
    dark: {},
  });
  assert.equal(
    findings.some((finding) => finding.mode === "light" && finding.pair === "foreground/background"),
    false
  );
});

test("未给 styles 时不产生结果", () => {
  assert.deepEqual(summarizeThemeContrastApca(undefined), []);
});

test("默认主题的全量结果：每条都是 WCAG 达标且低于对应角色门槛", () => {
  const findings = summarizeThemeContrastApca(defaultThemeState.styles);
  for (const finding of findings) {
    assert.ok(finding.mode === "light" || finding.mode === "dark");
    assert.ok(finding.wcag >= 4.5, finding.pair);
    assert.ok(finding.lc < minLcForPair(finding.pair), finding.pair);
  }
});
