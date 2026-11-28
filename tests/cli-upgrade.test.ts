import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { evaluateThemeContrast, type ContrastPair } from "../utils/contrast-check";

const PAIRS: ContrastPair[] = [
  ["primary", "primary-foreground", 3],
  ["background", "foreground", 4.5],
];
const BOUNDARY = 2.6;

const SITE_LIGHT: Record<string, string> = {
  radius: "0.5rem",
  background: "#111111",
  foreground: "#111111",
  primary: "#000000",
  "primary-foreground": "#ffffff",
};
const SITE_DARK: Record<string, string> = {
  radius: "0.5rem",
  background: "#111111",
  foreground: "#ffffff",
  primary: "#ffffff",
  "primary-foreground": "#111111",
};

const digestOf = (value: unknown) =>
  createHash("sha256")
    .update(JSON.stringify(value ?? null))
    .digest("hex")
    .slice(0, 16);

const SITE_CSS_VARS = { theme: { label: "Fake" }, light: SITE_LIGHT, dark: SITE_DARK };

async function withFakeSite(fn: (base: string) => Promise<void>) {
  const server = createServer((req, res) => {
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/fake") return json({ name: "Fake", cssVars: SITE_CSS_VARS });
    if (url === "/r/check" && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        json(evaluateThemeContrast({ light: body.light, dark: body.dark }, PAIRS, BOUNDARY));
      });
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  try {
    await fn("http://127.0.0.1:" + port);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}

type RunResult = { code: number | null; stdout: string };

function runCli(base: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["cli/ztheme.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ZTHEME_BASE: base },
    });
    let stdout = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stdout += c));
    child.on("close", (code) => resolve({ code, stdout }));
  });
}

function lockFile(lock: unknown) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-upgrade-"));
  mkdirSync(join(root, ".ztheme"), { recursive: true });
  const path = join(root, ".ztheme", "theme-lock.json");
  writeFileSync(path, JSON.stringify(lock), "utf8");
  return { path, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const OLD_LOCK = {
  slug: "fake",
  themeDigest: "0000000000000000",
  assertions: [],
  tokens: {
    light: { ...SITE_LIGHT, primary: "#111111" },
    dark: { ...SITE_DARK },
  },
  result: { fails: [], warns: [], unknown: [] },
};

test("站点主题更新时列出令牌 diff 与对比度影响；--strict 退出 1", async () => {
  const { path, cleanup } = lockFile(OLD_LOCK);
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(base, ["upgrade", "--check", "--lock", path]);
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /漂移：站点上的 fake 已更新/);
      assert.match(run.stdout, /令牌变化：新增 0 \/ 删除 0 \/ 修改 1/);
      assert.match(run.stdout, /light --primary：#111111 → #000000/);
      assert.match(run.stdout, /对比度影响：新增问题 1、修复 0、新增无法判定 0/);
      assert.match(run.stdout, /background\/foreground/);

      const strict = await runCli(base, ["upgrade", "--check", "--strict", "--lock", path]);
      assert.equal(strict.code, 1, strict.stdout);
    });
  } finally {
    cleanup();
  }
});

test("digest 一致时报告无漂移，--strict 也是 0", async () => {
  const { path, cleanup } = lockFile({
    ...OLD_LOCK,
    themeDigest: digestOf(SITE_CSS_VARS),
  });
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(base, ["upgrade", "--check", "--strict", "--lock", path]);
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /无漂移：站点上的 fake 与锁定版本一致/);
    });
  } finally {
    cleanup();
  }
});

test("旧版锁文件没有令牌快照时给出重跑 init 的提示", async () => {
  const { path, cleanup } = lockFile({
    slug: "fake",
    themeDigest: "0000000000000000",
    assertions: [],
  });
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(base, ["upgrade", "--check", "--lock", path]);
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /没有令牌快照/);
      assert.match(run.stdout, /重跑 ztheme init fake/);
    });
  } finally {
    cleanup();
  }
});

test("锁文件不存在 → 退出码 2", async () => {
  await withFakeSite(async (base) => {
    const run = await runCli(base, [
      "upgrade",
      "--check",
      "--lock",
      "/nonexistent/theme-lock.json",
    ]);
    assert.equal(run.code, 2, run.stdout);
    assert.match(run.stdout, /找不到锁文件/);
  });
});

test("不带 --check 时提示当前只支持检查", async () => {
  const { path, cleanup } = lockFile(OLD_LOCK);
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(base, ["upgrade", "--lock", path]);
      assert.equal(run.code, 2, run.stdout);
      assert.match(run.stdout, /upgrade --check/);
    });
  } finally {
    cleanup();
  }
});
