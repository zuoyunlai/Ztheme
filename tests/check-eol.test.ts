import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const SCRIPT = join(process.cwd(), "scripts", "check-eol.mjs");

function git(cwd: string, args: string[]) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function repoWithCrlfCommit() {
  const root = mkdtempSync(join(tmpdir(), "ztheme-eol-"));
  git(root, ["init", "-q"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "Test"]);
  git(root, ["config", "core.autocrlf", "false"]);

  writeFileSync(join(root, "a.ts"), "export const a = 1;\n", "utf8");
  git(root, ["add", "a.ts"]);
  git(root, ["commit", "-q", "-m", "base"]);

  writeFileSync(join(root, "a.ts"), "export const a = 1;\r\nexport const b = 2;\r\n", "utf8");
  git(root, ["add", "a.ts"]);
  git(root, ["commit", "-q", "-m", "crlf"]);
  return root;
}

test("--base 能发现历史提交里的 CRLF，而不是只看干净工作区", () => {
  const root = repoWithCrlfCommit();

  const result = spawnSync(process.execPath, [SCRIPT, "--base", "HEAD~1"], {
    cwd: root,
    encoding: "utf8",
  });

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /a\.ts/);
});

test("不传 --base 时保持原行为：干净工作区通过", () => {
  const root = repoWithCrlfCommit();

  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: root,
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("--all 不依赖本次 diff：历史提交里的 CRLF 也会被扫出来", () => {
  const root = repoWithCrlfCommit();

  const result = spawnSync(process.execPath, [SCRIPT, "--all"], {
    cwd: root,
    encoding: "utf8",
  });

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /a\.ts/);
});
