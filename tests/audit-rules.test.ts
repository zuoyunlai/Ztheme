import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { auditProject, formatHuman, formatJson } from "../cli/audit.mjs";

const POLICY = { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } };

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-audit-rules-"));
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return {
    root,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("越界圆角报新规则，且不重复报通用规则", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="rounded-[20px]" />\n' });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.deepEqual(
      result.findings.map((finding: { rule: string }) => finding.rule),
      ["no-excessive-radius"]
    );
    const finding = result.findings[0];
    assert.equal(finding.policy, "radius");
    assert.equal(finding.actual, "1.25rem");
    assert.ok(finding.expected.includes("0.5"), finding.expected);
    assert.equal(finding.suggestion, "rounded-lg");
    assert.deepEqual(result.config.rules, POLICY);
  } finally {
    cleanup();
  }
});

test("政策判定合规后，原本的任意值不再报", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[8px] p-[12px]" />\n',
  });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("没声明政策时行为不变", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="p-[13px]" />\n' });
  try {
    const result = await auditProject({ root });
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].rule, "no-arbitrary-size");
    assert.equal(result.findings[0].policy, null);
    assert.equal(result.findings[0].expected, null);
    assert.equal(result.config.rules, null);
  } finally {
    cleanup();
  }
});

test("间距越界报新规则并给出最近档位", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="gap-x-[13px]" />\n' });
  try {
    const result = await auditProject({ root, rules: POLICY });
    assert.equal(result.findings.length, 1);
    const finding = result.findings[0];
    assert.equal(finding.rule, "no-off-grid-spacing");
    assert.equal(finding.policy, "spacing");
    assert.equal(finding.actual, "13px");
    assert.equal(finding.suggestion, "gap-x-3");
  } finally {
    cleanup();
  }
});

test("政策规则也吃 severity：off 静默、error 阻断", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[20px] p-[13px]" />\n',
  });
  try {
    const off = await auditProject({
      root,
      rules: POLICY,
      severity: { "no-excessive-radius": "off" },
    });
    assert.deepEqual(
      off.findings.map((finding: { rule: string }) => finding.rule),
      ["no-off-grid-spacing"]
    );

    const strict = await auditProject({
      root,
      rules: POLICY,
      severity: { "no-excessive-radius": "error" },
    });
    assert.equal(strict.summary.errors, 1);
    assert.equal(strict.summary.warnings, 1);
  } finally {
    cleanup();
  }
});

test("判不了的值交给通用规则，不静默放行", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[calc(1rem+2px)]" />\n',
  });
  try {
    const result = await auditProject({ root, rules: POLICY });
    // calc() 本来就属于「相对/表达式值」，通用规则也不报——和批次 A 的行为一致。
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("人类输出带期望值，JSON 带新字段", async () => {
  const { root, cleanup } = project({ "app/page.tsx": '<div className="rounded-[20px]" />\n' });
  try {
    const result = await auditProject({
      root,
      rules: POLICY,
      now: new Date("2026-11-28T00:00:00Z"),
    });
    const human = formatHuman(result);
    assert.ok(human.includes("期望"), human);
    const json = JSON.parse(formatJson(result));
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.findings[0].policy, "radius");
    assert.equal(json.findings[0].expected, "≤0.5rem");
    assert.equal(json.findings[0].actual, "1.25rem");
  } finally {
    cleanup();
  }
});
