import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { auditProject } from "../cli/audit.mjs";
import { applyFixes } from "../cli/fix.mjs";

const THEME = {
  slug: "fake",
  source: "test",
  tokens: {
    light: {
      background: "#ffffff",
      foreground: "#111111",
      primary: "#3b82f6",
      "muted-foreground": "#6b7280",
      border: "#e5e7eb",
    },
    dark: { background: "#111111", foreground: "#ffffff", primary: "#60a5fa" },
  },
};

const POLICY = { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } };

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-fixable-"));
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

async function scan(source: string, options: Record<string, unknown> = {}) {
  const { root, cleanup } = project({ "app/page.tsx": source });
  try {
    return await auditProject({ root, theme: THEME, ...options });
  } finally {
    cleanup();
  }
}

test("圆角越界：fix 覆盖整个类名，置信度是 policy", async () => {
  const source = '<div className="rounded-[20px]" />\n';
  const result = await scan(source, { rules: POLICY });
  const fix = result.findings[0].fix;
  assert.equal(fix.text, "rounded-lg");
  assert.equal(fix.confidence, "policy");
  assert.equal(applyFixes(source, [fix]), '<div className="rounded-lg" />\n');
});

test("间距越界：fix 覆盖整个类名并换成最近档", async () => {
  const source = '<div className="gap-x-[13px]" />\n';
  const result = await scan(source, { rules: POLICY });
  const fix = result.findings[0].fix;
  assert.equal(fix.text, "gap-x-3");
  assert.equal(applyFixes(source, [fix]), '<div className="gap-x-3" />\n');
});

test("颜色与 token 完全一致：换成 token 类，置信度 exact", async () => {
  const source = '<div className="bg-[#3b82f6]" />\n';
  const result = await scan(source);
  const finding = result.findings[0];
  assert.equal(finding.suggestion, "--primary");
  assert.equal(finding.fix.text, "bg-primary");
  assert.equal(finding.fix.confidence, "exact");
  assert.equal(applyFixes(source, [finding.fix]), '<div className="bg-primary" />\n');
});

test("近似色：照修，但标成 near 供人先看", async () => {
  const source = '<div className="bg-[#4a86ec]" />\n';
  const result = await scan(source);
  const finding = result.findings[0];
  assert.equal(finding.fix.text, "bg-primary");
  assert.equal(finding.fix.confidence, "near");
});

test("离主题太远：只报告，不给建议也不给 fix", async () => {
  const source = '<div className="bg-[#9aa9b8]" />\n';
  const result = await scan(source);
  assert.equal(result.findings[0].suggestion, null);
  assert.equal(result.findings[0].fix, null);
});

test("行内颜色：fix 只覆盖颜色字面量，不碰属性名与引号", async () => {
  const source = '<span style={{ color: "#666" }} />\n';
  const result = await scan(source);
  const finding = result.findings[0];
  assert.ok(finding.fix.text.startsWith("var(--"), finding.fix.text);
  const fixed = applyFixes(source, [finding.fix]);
  assert.equal(fixed, '<span style={{ color: "' + finding.fix.text + '" }} />\n');
  assert.ok(!fixed.includes("#666"));
});

test("行内组合值（boxShadow）不可自动修", async () => {
  const source = '<span style={{ boxShadow: "0 2px 4px #000" }} />\n';
  const result = await scan(source);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].fix, null);
});

test("没有主题就不产生 fix", async () => {
  const source = '<div className="bg-[#3b82f6]" />\n';
  const { root, cleanup } = project({ "app/page.tsx": source });
  try {
    const result = await auditProject({ root });
    assert.equal(result.findings[0].fix, null);
  } finally {
    cleanup();
  }
});

test("同一行多个命中各自有区间，一起应用全部命中", async () => {
  const source = '<div className="rounded-[20px] p-[13px]" />\n';
  const result = await scan(source, { rules: POLICY });
  const fixes = result.findings.map((finding: { fix: unknown }) => finding.fix);
  assert.equal(fixes.length, 2);
  assert.equal(applyFixes(source, fixes), '<div className="rounded-lg p-3" />\n');
});

test("修复不碰注释和文档字符串，二次扫描与应用保持幂等", async () => {
  const source = [
    '// bg-[#3b82f6] p-[13px]',
    "/* text-[#123456] rounded-[20px] */",
    'const help = "Use bg-[#fff] p-[13px]";',
    '<div className="bg-[#3b82f6] p-[13px]" /> // gap-x-[13px]',
    'const classes = cn(`rounded-[20px] ${active ? "gap-x-[13px]" : ""}`);',
    "",
  ].join("\n");
  const result = await scan(source, { rules: POLICY });
  assert.equal(result.findings.length, 4);
  const fixes = result.findings.map(
    (finding: { evidence: string; fix: { start: number; end: number } }) => {
      assert.equal(source.slice(finding.fix.start, finding.fix.end), finding.evidence);
      return finding.fix;
    }
  );
  const fixed = applyFixes(source, fixes);
  assert.equal(
    fixed,
    [
      '// bg-[#3b82f6] p-[13px]',
      "/* text-[#123456] rounded-[20px] */",
      'const help = "Use bg-[#fff] p-[13px]";',
      '<div className="bg-primary p-3" /> // gap-x-[13px]',
      'const classes = cn(`rounded-lg ${active ? "gap-x-3" : ""}`);',
      "",
    ].join("\n")
  );

  const second = await scan(fixed, { rules: POLICY });
  assert.equal(second.findings.length, 0);
  assert.equal(applyFixes(fixed, []), fixed);
});
