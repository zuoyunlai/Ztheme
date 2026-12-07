import assert from "node:assert/strict";
import test from "node:test";

import { A11Y_BASELINE, a11yForTheme } from "../utils/a11y-baseline";
import { defaultPresets } from "../utils/theme-presets";

test("基线记录扫描引擎与规则集，0 违规不等于没扫", () => {
  assert.ok(A11Y_BASELINE.scannedAt, "缺 scannedAt：分不清「跑过且干净」与「没跑过」");
  assert.equal(A11Y_BASELINE.scan?.engine?.name, "axe-core");
  assert.ok(A11Y_BASELINE.scan?.engine?.version);
  assert.notEqual(A11Y_BASELINE.scan?.engine?.version, "unknown");
  assert.ok(A11Y_BASELINE.scan?.themeRules.includes("color-contrast"));
  assert.ok(A11Y_BASELINE.scan?.themeRules.includes("target-size"));
});

test("42 套预设每套都有 light/dark 两个模式的真机结果", () => {
  const slugs = Object.keys(defaultPresets).sort();
  assert.equal(A11Y_BASELINE.totals.themes, slugs.length);

  for (const slug of slugs) {
    const report = a11yForTheme(slug);
    assert.equal(report.audited, true, `${slug} 缺审计结果`);
    assert.ok(report.light, `${slug} 缺 light`);
    assert.ok(report.dark, `${slug} 缺 dark`);
    assert.equal(report.scannedAt, A11Y_BASELINE.scannedAt);
    assert.deepEqual(report.engine, A11Y_BASELINE.scan?.engine);
  }
});

test("未收录的主题如实返回 audited=false，而不是默认 0 违规", () => {
  const report = a11yForTheme("__not-a-preset__");
  assert.equal(report.audited, false);
  assert.equal(report.nodes, 0);
  assert.equal(report.light, undefined);
});
