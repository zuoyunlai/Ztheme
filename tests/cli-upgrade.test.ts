import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    if (url === "/r/themes/fake/rules")
      return json({ verified: { ok: true, rules: { basis: "derived" } }, assertions: [] });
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
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

type RunResult = { code: number | null; stdout: string };

const CLI = join(process.cwd(), "cli", "ztheme.mjs");

function runCli(base: string, args: string[], cwd = process.cwd()): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd,
      env: {
        ...process.env,
        ZTHEME_BASE: base,
        GIT_AUTHOR_NAME: "ztheme-test",
        GIT_AUTHOR_EMAIL: "ztheme-test@example.invalid",
        GIT_COMMITTER_NAME: "ztheme-test",
        GIT_COMMITTER_EMAIL: "ztheme-test@example.invalid",
      },
    });
    let stdout = "";
    child.stdout.on("data", (c) => (stdout += c));
    child.stderr.on("data", (c) => (stdout += c));
    // 看门狗：子进程卡住时杀掉并回 -1，让用例失败得明确，而不是把整套拖住
    const watchdog = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("close", (code) => {
      clearTimeout(watchdog);
      resolve({ code, stdout });
    });
  });
}

const cssFor = (vars: { light: Record<string, string>; dark: Record<string, string> }) =>
  [
    "/* ztheme: fake —— 由测试生成 */",
    ":root {",
    ...Object.entries(vars.light).map(([token, value]) => `  --${token}: ${value};`),
    "}",
    "",
    ".dark {",
    ...Object.entries(vars.dark).map(([token, value]) => `  --${token}: ${value};`),
    "}",
    "",
  ].join("\n");

function gitProject(lock: unknown, css: string) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-pr-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "ztheme-test",
        GIT_AUTHOR_EMAIL: "ztheme-test@example.invalid",
        GIT_COMMITTER_NAME: "ztheme-test",
        GIT_COMMITTER_EMAIL: "ztheme-test@example.invalid",
      },
    });
  mkdirSync(join(root, ".ztheme"), { recursive: true });
  mkdirSync(join(root, "ztheme"), { recursive: true });
  writeFileSync(join(root, ".ztheme", "theme-lock.json"), JSON.stringify(lock), "utf8");
  writeFileSync(join(root, "ztheme", "fake.css"), css, "utf8");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return {
    root,
    git,
    lockPath: join(root, ".ztheme", "theme-lock.json"),
    cssPath: join(root, "ztheme", "fake.css"),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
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

test("upgrade --pr 默认 dry-run：打印计划，不改文件、不建分支", async () => {
  const project = gitProject(OLD_LOCK, cssFor(OLD_LOCK.tokens));
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(
        base,
        ["upgrade", "--pr", "--lock", ".ztheme/theme-lock.json", "--file", "ztheme/fake.css"],
        project.root
      );
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /dry-run/);
      assert.match(run.stdout, /ztheme\/upgrade-fake/);
      assert.equal(project.git("branch", "--list", "ztheme/*").trim(), "");
      assert.match(readFileSync(project.cssPath, "utf8"), /--primary: #111111;/);
    });
  } finally {
    project.cleanup();
  }
});

test("本地 CSS 与锁定令牌不一致时拒绝升级，--force 才继续", async () => {
  const driftedCss = cssFor({
    light: { ...OLD_LOCK.tokens.light, primary: "#999999" },
    dark: OLD_LOCK.tokens.dark,
  });
  const project = gitProject(OLD_LOCK, driftedCss);
  try {
    await withFakeSite(async (base) => {
      const refused = await runCli(
        base,
        [
          "upgrade",
          "--pr",
          "--write",
          "--lock",
          ".ztheme/theme-lock.json",
          "--file",
          "ztheme/fake.css",
        ],
        project.root
      );
      assert.equal(refused.code, 2, refused.stdout);
      assert.match(refused.stdout, /--force/);

      const forced = await runCli(
        base,
        [
          "upgrade",
          "--pr",
          "--write",
          "--force",
          "--lock",
          ".ztheme/theme-lock.json",
          "--file",
          "ztheme/fake.css",
        ],
        project.root
      );
      assert.equal(forced.code, 0, forced.stdout);
      assert.match(readFileSync(project.cssPath, "utf8"), /--primary: #000000;/);
    });
  } finally {
    project.cleanup();
  }
});

test("upgrade --pr --write 创建分支、重写 CSS 并更新锁文件", async () => {
  const project = gitProject(OLD_LOCK, cssFor(OLD_LOCK.tokens));
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(
        base,
        [
          "upgrade",
          "--pr",
          "--write",
          "--lock",
          ".ztheme/theme-lock.json",
          "--file",
          "ztheme/fake.css",
        ],
        project.root
      );
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /已创建分支 ztheme\/upgrade-fake/);
      assert.equal(project.git("branch", "--show-current").trim(), "ztheme/upgrade-fake");

      const css = readFileSync(project.cssPath, "utf8");
      assert.match(css, /--primary: #000000;/);

      const lock = JSON.parse(readFileSync(project.lockPath, "utf8")) as {
        tokens: { light: Record<string, string> };
        themeDigest: string;
      };
      assert.equal(lock.tokens.light.primary, "#000000");
      assert.notEqual(lock.themeDigest, OLD_LOCK.themeDigest);
      assert.equal(project.git("status", "--porcelain").trim(), "");
    });
  } finally {
    project.cleanup();
  }
});

test("没有漂移时 upgrade --pr 直接说明不需要升级", async () => {
  const project = gitProject(
    { ...OLD_LOCK, themeDigest: digestOf(SITE_CSS_VARS) },
    cssFor(OLD_LOCK.tokens)
  );
  try {
    await withFakeSite(async (base) => {
      const run = await runCli(
        base,
        ["upgrade", "--pr", "--lock", ".ztheme/theme-lock.json", "--file", "ztheme/fake.css"],
        project.root
      );
      assert.equal(run.code, 0, run.stdout);
      assert.match(run.stdout, /无漂移，不需要升级/);
      assert.equal(project.git("branch", "--list", "ztheme/*").trim(), "");
    });
  } finally {
    project.cleanup();
  }
});
