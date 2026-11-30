import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const CLI = join(process.cwd(), "cli", "ztheme.mjs");

function run(args: string[], cwd?: string) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", cwd });
}

test("未知参数不再被静默忽略：退出码 2", () => {
  const result = run(["list", "--strcit"]);
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes("--strcit"));
});

test("命令不支持的参数：退出码 2", () => {
  const result = run(["list", "--strict"]);
  assert.equal(result.status, 2, result.stderr);
});

test("带值参数缺值：退出码 2，不再静默取消预算", () => {
  const result = run(["audit", "--max-warnings"]);
  assert.equal(result.status, 2, result.stderr);
  assert.ok(result.stderr.includes("--max-warnings"));
});

test("check --lock 无参数可用：不再报缺少 target", () => {
  // 空目录里没有锁文件，应该走到「找不到锁文件」，而不是参数校验失败
  const empty = mkdtempSync(join(tmpdir(), "ztheme-lock-"));
  const result = run(["check", "--lock"], empty);
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes("找不到锁文件"), result.stderr);
});
