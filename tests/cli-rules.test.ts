import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

// 这些用例都不指定主题，audit 不会发起 HTTP；BASE 只是占位。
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
  const root = mkdtempSync(join(tmpdir(), "ztheme-rules-cli-"));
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

test("项目规则生效：JSON 带 policy / expected / suggestion", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[20px]" />\n',
    ".ztheme/rules.json": JSON.stringify({ schemaVersion: 1, radius: { maxRem: 0.5 } }),
  });
  try {
    const run = await runCli(["audit", root, "--json"]);
    assert.equal(run.code, 0, run.stderr);
    const json = JSON.parse(run.stdout);
    assert.equal(json.findings[0].rule, "no-excessive-radius");
    assert.equal(json.findings[0].suggestion, "rounded-lg");
    assert.equal(json.findings[0].policy, "radius");
    assert.deepEqual(json.config.rules, { radius: { maxRem: 0.5 }, spacing: null });
  } finally {
    cleanup();
  }
});

test("规则文件非法 → 退出码 2", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": "<div />\n",
    ".ztheme/rules.json": JSON.stringify({ radius: { maxRem: "半" } }),
  });
  try {
    const run = await runCli(["audit", root, "--json"]);
    assert.equal(run.code, 2);
    assert.ok(run.stderr.includes("rules.json"), run.stderr);
  } finally {
    cleanup();
  }
});

test("规则文件不是 JSON → 退出码 2", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": "<div />\n",
    ".ztheme/rules.json": "{ radius: ",
  });
  try {
    const run = await runCli(["audit", root, "--json"]);
    assert.equal(run.code, 2);
    assert.ok(run.stderr.includes("rules.json"), run.stderr);
  } finally {
    cleanup();
  }
});

test("未知字段只警告，不影响退出码", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": "<div />\n",
    ".ztheme/rules.json": JSON.stringify({ forbidden: [] }),
  });
  try {
    const run = await runCli(["audit", root, "--json"]);
    assert.equal(run.code, 0, run.stderr);
    assert.ok(run.stderr.includes("forbidden"), run.stderr);
  } finally {
    cleanup();
  }
});

test("间距修复先吸附项目基准，再换算 Tailwind 4px 刻度", async () => {
  const cases = [
    { baseUnit: 8, suggestion: "p-4" },
    { baseUnit: 4, suggestion: "p-3" },
    { baseUnit: 5, suggestion: null },
  ];

  for (const { baseUnit, suggestion } of cases) {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="p-[13px]" />\n',
      ".ztheme/rules.json": JSON.stringify({ spacing: { baseUnit } }),
    });
    try {
      const run = await runCli(["audit", root, "--json"]);
      assert.equal(run.code, 0, run.stderr);
      const finding = JSON.parse(run.stdout).findings.find(
        (item: { rule: string }) => item.rule === "no-off-grid-spacing"
      );
      assert.ok(finding, `baseUnit=${baseUnit} 应产生间距 finding`);
      assert.equal(finding.suggestion, suggestion, `baseUnit=${baseUnit}`);
      assert.equal(finding.fix?.text ?? null, suggestion, `baseUnit=${baseUnit} 的 fix`);
    } finally {
      cleanup();
    }
  }
});

test("人类输出里能直接看到期望值", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="p-[13px]" />\n',
    ".ztheme/rules.json": JSON.stringify({ spacing: { baseUnit: 4 } }),
  });
  try {
    const run = await runCli(["audit", root]);
    assert.equal(run.code, 0, run.stderr);
    assert.ok(run.stdout.includes("期望 4 的倍数"), run.stdout);
    assert.ok(run.stdout.includes("p-3"), run.stdout);
  } finally {
    cleanup();
  }
});
