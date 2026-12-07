import assert from "node:assert/strict";
import test from "node:test";

import { defaultPresets } from "../utils/theme-presets";
import { mergeThemeStylesWithDefaults } from "../utils/theme-styles";
import { assembleAudit } from "../utils/theme-audit";
import { buildAuditExplainInput, buildFindingsExplainInput } from "../utils/ai/audit-explain";

const styles = mergeThemeStylesWithDefaults(defaultPresets["modern-minimal"]!.styles);

test("审计解释输入只带判定相关字段，并限制条目数量", () => {
  const report = assembleAudit({
    slug: "modern-minimal",
    label: "Modern Minimal",
    origin: "测试",
    source: "curated",
    styles,
  });

  const input = buildAuditExplainInput({ label: "Modern Minimal", report, styles });
  assert.equal(input.label, "Modern Minimal");
  assert.equal(input.badgeState, report.badgeState);
  assert.equal(input.tokens.background!.light, styles.light.background);
  assert.equal(input.tokens.primary!.dark, styles.dark.primary);
  assert.ok(Array.isArray(input.rules.failed));
  assert.ok(Array.isArray(input.cjk.failed));

  const noisy = {
    ...report,
    contrast: {
      ...report.contrast,
      fails: Array.from({ length: 30 }, (_, index) => `light primary/primary-foreground ${index}`),
      warns: [],
      unknown: [],
    },
  };
  const trimmed = buildAuditExplainInput({ label: "x", report: noisy, styles });
  assert.equal(trimmed.contrast.fails.length, 20);
});

test("场景发现只保留规则、消息与位置，限制 40 条", () => {
  const findings = Array.from({ length: 50 }, (_, index) => ({
    rule: "no-hardcoded-color",
    message: "颜色 #fff 应使用语义 token",
    file: `app/page-${index}.tsx`,
    line: index + 1,
  }));

  const input = buildFindingsExplainInput(findings);
  assert.equal(input.findings.length, 40);
  assert.equal(input.findings[0]!.rule, "no-hardcoded-color");
  assert.equal(input.findings[39]!.line, 40);
});
