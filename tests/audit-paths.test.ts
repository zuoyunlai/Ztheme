import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { auditProject } from "../cli/audit.mjs";

const HARD_CODED = 'export const A = () => <div className="bg-[#123456]">x</div>;\n';

function tree() {
  const root = mkdtempSync(join(tmpdir(), "ztheme-scan-"));
  mkdirSync(join(root, "inside", "src"), { recursive: true });
  writeFileSync(join(root, "inside", "src", "a.tsx"), HARD_CODED);
  writeFileSync(join(root, "outside.tsx"), HARD_CODED);
  return root;
}

test("include 越出 root 时不扫描外部文件", async () => {
  const root = tree();
  const result = await auditProject({ root: join(root, "inside"), include: ["../"] });
  assert.equal(result.findings.length, 0, JSON.stringify(result.findings));
  assert.ok(
    result.errors.some((error) => error.message.includes("include")),
    JSON.stringify(result.errors)
  );
});

test("嵌套的 node_modules 在任意层级都被排除", async () => {
  const root = tree();
  mkdirSync(join(root, "inside", "src", "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(root, "inside", "src", "node_modules", "pkg", "x.tsx"), HARD_CODED);
  const result = await auditProject({ root: join(root, "inside") });
  const files = result.findings.map((finding) => finding.file);
  assert.ok(
    files.some((file) => file.endsWith("a.tsx")),
    JSON.stringify(files)
  );
  assert.ok(!files.some((file) => file.includes("node_modules")), JSON.stringify(files));
});

test("显式 include 全部不存在时不回退扫描整仓", async () => {
  const root = tree();
  const result = await auditProject({ root: join(root, "inside"), include: ["not-exist-dir"] });
  assert.equal(result.findings.length, 0);
  assert.ok(result.errors.length > 0);
});

test("符号链接成环不会无限递归", async (t) => {
  const root = tree();
  const dir = join(root, "inside", "src");
  try {
    symlinkSync(dir, join(dir, "loop"), "dir");
  } catch {
    t.skip("当前环境不允许创建符号链接");
    return;
  }
  const result = await auditProject({ root: join(root, "inside") });
  assert.ok(result.findings.length >= 1);
});
