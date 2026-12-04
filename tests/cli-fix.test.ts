import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const BASE = "http://127.0.0.1:9";

type RunResult = { code: number | null; stdout: string; stderr: string };

function runCli(args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["cli/ztheme.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ZTHEME_BASE: BASE },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    // 看门狗：子进程卡住时杀掉并回 -1，让用例失败得明确，而不是把整套拖住
    const watchdog = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("close", (code) => {
      clearTimeout(watchdog);
      resolve({ code, stdout, stderr });
    });
  });
}

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-fix-cli-"));
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return {
    root,
    read: (name: string) => readFileSync(join(root, name), "utf8"),
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const RULES = JSON.stringify({ radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } });
const PAGE = '<div className="rounded-[20px]" />\n';

test("dry-run 打印 patch，但不改文件", async () => {
  const { root, read, cleanup } = project({
    "app/page.tsx": PAGE,
    ".ztheme/rules.json": RULES,
  });
  try {
    const run = await runCli(["audit", root, "--fix"]);
    assert.equal(run.code, 0, run.stderr);
    assert.ok(run.stdout.includes("--- a/app/page.tsx"), run.stdout);
    assert.ok(run.stdout.includes('-<div className="rounded-[20px]" />'), run.stdout);
    assert.ok(run.stdout.includes('+<div className="rounded-lg" />'), run.stdout);
    assert.equal(read("app/page.tsx"), PAGE, "dry-run 不应写盘");
  } finally {
    cleanup();
  }
});

test("--write 真正落盘，写后重扫不再报", async () => {
  const { root, read, cleanup } = project({
    "app/page.tsx": PAGE,
    ".ztheme/rules.json": RULES,
  });
  try {
    const run = await runCli(["audit", root, "--fix", "--write"]);
    assert.equal(run.code, 0, run.stderr);
    assert.equal(read("app/page.tsx"), '<div className="rounded-lg" />\n');
    assert.ok(run.stdout.includes("已写入"), run.stdout);
    assert.ok(run.stdout.includes("0 条告警"), run.stdout);
  } finally {
    cleanup();
  }
});

test("--write 不配 --fix 是配置错误，退出码 2", async () => {
  const { root, read, cleanup } = project({
    "app/page.tsx": PAGE,
    ".ztheme/rules.json": RULES,
  });
  try {
    const run = await runCli(["audit", root, "--write"]);
    assert.equal(run.code, 2);
    assert.ok(run.stderr.includes("--fix"), run.stderr);
    assert.equal(read("app/page.tsx"), PAGE);
  } finally {
    cleanup();
  }
});

test("--fix --json 给出 fixes 数组与 diff，仍然不写盘", async () => {
  const { root, read, cleanup } = project({
    "app/page.tsx": PAGE,
    ".ztheme/rules.json": RULES,
  });
  try {
    const run = await runCli(["audit", root, "--fix", "--json"]);
    assert.equal(run.code, 0, run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.fixes.length, 1);
    assert.equal(json.fixes[0].rule, "no-excessive-radius");
    assert.equal(json.fixes[0].to, "rounded-lg");
    assert.equal(json.fixes[0].confidence, "policy");
    assert.ok(json.diff.includes("+<div"));
    assert.equal(read("app/page.tsx"), PAGE);
  } finally {
    cleanup();
  }
});

test("近似色单独列出，提示先确认", async () => {
  const css =
    ":root {\n  --primary: #3b82f6;\n  --background: #ffffff;\n}\n.dark {\n  --primary: #60a5fa;\n  --background: #111111;\n}\n";
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="bg-[#4a86ec]" />\n',
    "ztheme/fake.css": css,
  });
  try {
    const run = await runCli(["audit", root, "--theme", "fake", "--fix"]);
    assert.equal(run.code, 0, run.stderr);
    assert.ok(run.stdout.includes("近似"), run.stdout);
    assert.ok(run.stdout.includes("bg-primary"), run.stdout);
  } finally {
    cleanup();
  }
});

test("没有可修命中时如实说明", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="bg-[#9aa9b8]" />\n',
  });
  try {
    const run = await runCli(["audit", root, "--fix"]);
    assert.equal(run.code, 0, run.stderr);
    assert.ok(run.stdout.includes("没有可自动修"), run.stdout);
  } finally {
    cleanup();
  }
});
