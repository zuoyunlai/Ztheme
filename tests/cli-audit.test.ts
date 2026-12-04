import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const FAKE_THEME = {
  name: "Fake",
  cssVars: {
    light: {
      background: "#ffffff",
      foreground: "#111111",
      primary: "#3b82f6",
      "primary-foreground": "#ffffff",
      "muted-foreground": "#6b7280",
      border: "#e5e7eb",
    },
    dark: {
      background: "#111111",
      foreground: "#ffffff",
      primary: "#60a5fa",
    },
  },
};

async function withFakeSite(fn: (base: string) => Promise<void>) {
  const server = createServer((req, res) => {
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/fake") return json(FAKE_THEME);
    if (url === "/r/themes/registry.json") return json({ items: [{ name: "fake" }] });
    if (url === "/r/themes/fake/rules") {
      return json({
        checks: { boundary: 2.6, pairs: [["primary", "primary-foreground", 3]] },
        assertions: [{ kind: "radius-tier", token: "control", expect: "md" }],
        rules: { advisory: [] },
      });
    }
    if (url === "/r/check" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ fails: [], warns: [], unknown: [], assertionResults: [] }));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await fn("http://127.0.0.1:" + port);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

type RunResult = { code: number | null; stdout: string; stderr: string };

function runCli(base: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["cli/ztheme.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ZTHEME_BASE: base },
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
  const root = mkdtempSync(join(tmpdir(), "ztheme-audit-cli-"));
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

const LOCK = JSON.stringify({ slug: "fake", label: "Fake", themeDigest: "deadbeef" });
const LOCAL_CSS =
  ":root {\n  --primary: #3b82f6;\n  --background: #ffffff;\n}\n.dark {\n  --primary: #60a5fa;\n  --background: #111111;\n}\n";

test("audit 从 lock 与本地 CSS 取主题，给 token 建议", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="bg-[#3b82f6] p-[13px]" />\n',
      ".ztheme/theme-lock.json": LOCK,
      "ztheme/fake.css": LOCAL_CSS,
    });
    try {
      const run = await runCli(base, ["audit", root, "--json"]);
      assert.equal(run.code, 0, run.stderr);
      const json = JSON.parse(run.stdout);
      assert.equal(json.theme.slug, "fake");
      assert.equal(json.theme.source, "lock");
      assert.equal(json.theme.suggestions, true);
      assert.equal(json.summary.warnings, 2);
      const color = json.findings.find((finding: { value: string }) => finding.value === "#3b82f6");
      assert.equal(color.suggestion, "--primary");
    } finally {
      cleanup();
    }
  });
});

test("没有 lock 时 --theme 从站点拉取主题；--max-warnings 0 会让告警失败", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="p-[13px]" />\n',
    });
    try {
      const run = await runCli(base, ["audit", root, "--theme", "fake", "--json"]);
      assert.equal(run.code, 0, run.stderr);
      const json = JSON.parse(run.stdout);
      assert.equal(json.theme.source, "site");
      assert.equal(json.summary.warnings, 1);

      const strict = await runCli(base, [
        "audit",
        root,
        "--theme",
        "fake",
        "--max-warnings",
        "0",
        "--json",
      ]);
      assert.equal(strict.code, 1, strict.stderr);
      const strictJson = JSON.parse(strict.stdout);
      assert.equal(strictJson.summary.warnings, 1);
    } finally {
      cleanup();
    }
  });
});

test("配置可以把规则提升为 error，退出码随之为 1", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="bg-[#3b82f6]" />\n',
      ".ztheme/audit.json": JSON.stringify({
        theme: "fake",
        severity: { "no-arbitrary-color": "error" },
      }),
    });
    try {
      const run = await runCli(base, ["audit", root, "--json"]);
      assert.equal(run.code, 1, run.stderr);
      const json = JSON.parse(run.stdout);
      assert.equal(json.summary.errors, 1);
      assert.equal(json.findings[0].severity, "error");
    } finally {
      cleanup();
    }
  });
});

test("没有主题时不阻断扫描，只关闭建议", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="p-[13px]" />\n',
    });
    try {
      const run = await runCli(base, ["audit", root, "--json"]);
      assert.equal(run.code, 0, run.stderr);
      const json = JSON.parse(run.stdout);
      assert.equal(json.theme.slug, null);
      assert.equal(json.theme.suggestions, false);
      assert.equal(json.findings[0].suggestion, null);
    } finally {
      cleanup();
    }
  });
});

test("--quiet 的人类输出只有摘要", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({
      "app/page.tsx": '<div className="p-[13px]" />\n',
      ".ztheme/theme-lock.json": LOCK,
      "ztheme/fake.css": LOCAL_CSS,
    });
    try {
      const run = await runCli(base, ["audit", root, "--quiet"]);
      assert.equal(run.code, 0, run.stderr);
      assert.ok(run.stdout.includes("ztheme audit"), run.stdout);
      assert.ok(!run.stdout.includes("app/page.tsx"), "quiet 模式不应列出文件");
    } finally {
      cleanup();
    }
  });
});

test("init 的 AGENTS.md 带上 audit 自查命令", async () => {
  await withFakeSite(async (base) => {
    const { root, cleanup } = project({});
    try {
      const run = await runCli(base, ["init", "fake", "--dir", root]);
      assert.equal(run.code, 0, run.stderr);
      const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
      assert.ok(agents.includes("npx ztheme-cli audit --json"), agents);
    } finally {
      cleanup();
    }
  });
});
