import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { evaluateThemeContrast, type ContrastPair } from "../utils/contrast-check";
import { analyzeCjkForProject } from "../utils/cjk-check";
import { evaluateAssertions } from "../utils/preset-rules";

const PAIRS: ContrastPair[] = [
  ["primary-foreground", "primary", 3],
  ["foreground", "background", 4.5],
];
const BOUNDARY = 2.6;

const ASSERTIONS = [
  { kind: "radius-tier", token: "control", expect: "md" },
  { kind: "tracking", expect: "normal" },
];

const FAKE_LIGHT: Record<string, string> = {
  radius: "0.375rem",
  background: "#ffffff",
  foreground: "#111111",
  primary: "#111111",
  "primary-foreground": "#ffffff",
  "tracking-normal": "0em",
};

const FAKE_DARK: Record<string, string> = {
  radius: "0.375rem",
  background: "#111111",
  foreground: "#ffffff",
  primary: "#ffffff",
  "primary-foreground": "#111111",
};

type FakeSiteOptions = { scenes?: boolean; omitAssertionResults?: boolean };

function fakeSiteHandler(options: FakeSiteOptions) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (options.scenes && url === "/r/scenes")
      return json({ version: 1, scenes: [{ id: "marketing" }, { id: "cards" }] });
    if (url === "/r/themes/registry.json") return json({ items: [{ name: "fake" }] });
    if (url === "/r/themes/fake/rules")
      return json({ checks: { boundary: BOUNDARY, pairs: PAIRS }, assertions: ASSERTIONS });
    if (url === "/r/themes/fake")
      return json({
        name: "Fake",
        cssVars: { theme: { label: "Fake" }, light: FAKE_LIGHT, dark: FAKE_DARK },
      });
    if (url === "/r/check" && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        json({
          ...evaluateThemeContrast({ light: body.light, dark: body.dark }, PAIRS, BOUNDARY),
          cjk: analyzeCjkForProject({ light: body.light, dark: body.dark }),
          ...(options.omitAssertionResults
            ? {}
            : {
                assertionResults: Array.isArray(body.assertions)
                  ? evaluateAssertions(body.assertions, { light: body.light, dark: body.dark })
                  : undefined,
              }),
        });
      });
      return;
    }
    res.writeHead(404).end();
  };
}

async function closeServer(server: ReturnType<typeof createServer>) {
  server.closeAllConnections?.();
  await new Promise<void>((r) => server.close(() => r()));
}

/**
 * 绑端口后先自检一次回环可达，不通就换端口重来。
 *
 * 本机 Windows 的动态端口范围被调到 1024–15000，与 Hyper-V/WSL 的排除区间
 * 重叠，`listen(0)` 偶尔会分到一个 bind 成功但连接被拒的端口（全套 verify
 * 并行跑时出现过两次）。让测试吃这个环境抖动没有诊断价值，换端口更直接。
 */
async function startReachableSite(handler: (req: IncomingMessage, res: ServerResponse) => void) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const server = createServer(handler);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const base = "http://127.0.0.1:" + port;
    try {
      await fetch(base + "/", { signal: AbortSignal.timeout(2000) });
      return { server, base };
    } catch {
      await closeServer(server);
    }
  }
  throw new Error("假站点连续 4 个端口都不可达（本机回环端口被系统占用）");
}

/**
 * 起一个假站点：只提供 CLI 需要的三个端点。
 *
 * 判定直接复用线上同一份 utils/contrast-check.ts —— 这不是「用实现测实现」，
 * 而是把 CLI 的行为锁在契约上：CLI 不许自带算法，必须把变量交给 /r/check。
 */
async function withFakeSite(fn: (base: string) => Promise<void>, options: FakeSiteOptions = {}) {
  const { server, base } = await startReachableSite(fakeSiteHandler(options));
  try {
    await fn(base);
  } finally {
    await closeServer(server);
  }
}

type RunResult = { code: number | null; stdout: string };

function runOnce(base: string, args: string[], env: Record<string, string>): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["cli/ztheme.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ...env, ZTHEME_BASE: base },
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

/**
 * 连不上站点时整轮重跑一次。
 *
 * CLI 自己已经重试 5 次（约 2.5 秒）；但整套 verify 并行跑时，假站点端口
 * 偶发被系统短暂掐断（见 startReachableSite 注释），再多给一次机会即可，
 * 真不可达仍会在第二次如实失败，不会掩盖连通性回归。
 */
async function runCli(
  base: string,
  args: string[],
  env: Record<string, string> = {}
): Promise<RunResult> {
  const first = await runOnce(base, args, env);
  if (!first.stdout.includes("连不上 Ztheme 站点")) return first;
  await new Promise((r) => setTimeout(r, 300));
  return runOnce(base, args, env);
}

const dir = mkdtempSync(join(tmpdir(), "ztheme-cli-"));

function css(name: string, body: string) {
  const file = join(dir, name + ".css");
  writeFileSync(file, body, "utf8");
  return file;
}

function twoModes(light: string, dark: string) {
  return ":root {\n" + light + "\n}\n.dark {\n" + dark + "\n}\n";
}

// 0.0.2 的实测缺陷：CLI 只认 hex/oklch，rgb/hsl/命名色被静默跳过，然后打印「对比度全部达标」。
test("站点首次连接失败会有限重试，而不是直接判失败", async () => {
  let calls = 0;
  const server = createServer((req, res) => {
    calls += 1;
    if (calls === 1) {
      req.socket.destroy();
      return;
    }
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/registry.json") return json({ items: [{ name: "fake" }] });
    if (url === "/r/themes/fake/rules")
      return json({ checks: { boundary: BOUNDARY, pairs: PAIRS }, assertions: ASSERTIONS });
    if (url === "/r/check" && req.method === "POST") {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        json({
          ...evaluateThemeContrast({ light: body.light, dark: body.dark }, PAIRS, BOUNDARY),
          cjk: analyzeCjkForProject({ light: body.light, dark: body.dark }),
        });
      });
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  try {
    const file = css(
      "retry",
      twoModes(
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #ffffff;\n--foreground: #111111;",
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #111111;\n--foreground: #ffffff;"
      )
    );
    const run = await runCli("http://127.0.0.1:" + port, ["check", "--file", file, "--strict"]);
    assert.equal(run.code, 0, run.stdout);
    assert.ok(calls >= 2, "应至少重试一次");
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test("四种颜色写法给出同一个判定", async () => {
  await withFakeSite(async (base) => {
    const variants: Record<string, string> = {
      hex: "--primary: #cccccc;\n--primary-foreground: #ffffff;",
      rgb: "--primary: rgb(204 204 204);\n--primary-foreground: rgb(255 255 255);",
      hsl: "--primary: hsl(0 0% 80%);\n--primary-foreground: hsl(0 0% 100%);",
      named: "--primary: #cccccc;\n--primary-foreground: white;",
    };
    const outputs: string[] = [];
    for (const [name, body] of Object.entries(variants)) {
      const file = css(name, twoModes(body, body));
      const { code, stdout } = await runCli(base, ["check", "--file", file, "--strict"]);
      assert.equal(code, 1, name + " 应判失败\n" + stdout);
      assert.ok(stdout.includes("primary-foreground/primary=1.61"), name + " 应报出 1.61");
      assert.ok(!stdout.includes("对比度全部达标"), name + " 不能报达标");
      // Windows 路径带反斜杠：两种分隔符都要归一
      outputs.push(stdout.replace(/[^\s：]*\.css/g, "<file>"));
    }
    for (const o of outputs) assert.equal(o, outputs[0], "四种写法的结论必须逐字相同");
  });
});

test("末行缺分号仍能读到变量", async () => {
  await withFakeSite(async (base) => {
    const body = "--primary: #cccccc;\n--primary-foreground: #ffffff";
    const file = css("no-semi", twoModes(body, body));
    const { code, stdout } = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(code, 1, stdout);
    assert.ok(stdout.includes("primary-foreground/primary=1.61"), "缺分号不该丢变量");
  });
});

test("无法判定既不算达标，--strict 也要判失败", async () => {
  await withFakeSite(async (base) => {
    const file = css(
      "unknown",
      twoModes(
        "--primary: color-mix(in oklch, red 50%, blue);\n--primary-foreground: #ffffff;",
        "--primary: transparent;\n--primary-foreground: #ffffff;"
      )
    );
    const strict = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(strict.code, 1, strict.stdout);
    assert.ok(strict.stdout.includes("无法判定"), strict.stdout);
    assert.ok(!strict.stdout.includes("对比度全部达标"), strict.stdout);

    const loose = await runCli(base, ["check", "--file", file]);
    assert.equal(loose.code, 0, "不带 --strict 时只报告不阻断");
    assert.ok(loose.stdout.includes("无法判定"), loose.stdout);
  });
});

test("达标配色 --strict 退出 0；目录可一次跑完", async () => {
  await withFakeSite(async (base) => {
    const okFile = css(
      "ok",
      twoModes(
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;",
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;"
      )
    );
    const single = await runCli(base, ["check", "--file", okFile, "--strict"]);
    assert.equal(single.code, 0, single.stdout);
    assert.ok(single.stdout.includes("对比度全部达标"), single.stdout);

    const all = await runCli(base, ["check", "--file", dir]);
    assert.ok(all.stdout.includes("合计："), all.stdout);
  });
});

test("项目侧 CJK 回退：声明了 font-sans 却没有中文家族 → 报出且 --strict 失败", async () => {
  await withFakeSite(async (base) => {
    const file = css(
      "cjk-missing",
      twoModes(
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;\n--font-sans: Inter, sans-serif;",
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;\n--font-sans: Inter, sans-serif;"
      )
    );
    const strict = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(strict.code, 1, strict.stdout);
    assert.ok(strict.stdout.includes("CJK 回退"), strict.stdout);
    assert.ok(strict.stdout.includes("Inter, sans-serif"), strict.stdout);

    const loose = await runCli(base, ["check", "--file", file]);
    assert.equal(loose.code, 0, "不带 --strict 时 CJK 只报告不阻断");
    assert.ok(loose.stdout.includes("CJK 回退"), loose.stdout);
  });
});

test("项目侧 CJK 回退：带苹方通过；没声明字体令牌不出现 CJK 段落", async () => {
  await withFakeSite(async (base) => {
    const ready = css(
      "cjk-ready",
      twoModes(
        '--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;\n--font-sans: Inter, "PingFang SC", sans-serif;',
        '--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;\n--font-sans: Inter, "PingFang SC", sans-serif;'
      )
    );
    const ok = await runCli(base, ["check", "--file", ready, "--strict"]);
    assert.equal(ok.code, 0, ok.stdout);
    assert.ok(ok.stdout.includes("CJK 回退"), ok.stdout);

    const plain = css(
      "cjk-absent",
      twoModes(
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;",
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;"
      )
    );
    const none = await runCli(base, ["check", "--file", plain, "--strict"]);
    assert.equal(none.code, 0, none.stdout);
    assert.ok(!none.stdout.includes("CJK 回退"), "没声明字体令牌就不该出现 CJK 段落");
  });
});

test("没有任何契约配对的 CSS 在 --strict 下不能算通过", async () => {
  await withFakeSite(async (base) => {
    const file = css("no-pairs", ":root {\n  --brand: #ffffff;\n}\n");

    const strict = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(strict.code, 1, strict.stdout);
    assert.ok(/无法判定|没有任何/.test(strict.stdout), strict.stdout);
    assert.ok(!strict.stdout.includes("对比度全部达标"), strict.stdout);

    const loose = await runCli(base, ["check", "--file", file]);
    assert.equal(loose.code, 0, "不带 --strict 时只报告不阻断");
  });
});

test("只声明 light、缺 dark 时 --strict 失败", async () => {
  await withFakeSite(async (base) => {
    const file = css(
      "light-only",
      ":root {\n  --primary: #111111;\n  --primary-foreground: #ffffff;\n}\n"
    );

    const strict = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(strict.code, 1, strict.stdout);
    assert.ok(strict.stdout.includes("dark"), strict.stdout);
  });
});

test("站点没返回 cjk 时明确提示跳过，而不是静默当成通过", async () => {
  // 旧站点（0.0.9 之前）响应里没有 cjk 字段：CLI 必须说出来，
  // 不能把「没判」包装成「通过」。
  const { server, base } = await startReachableSite((req, res) => {
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/registry.json") return json({ items: [{ name: "fake" }] });
    if (url === "/r/themes/fake/rules")
      return json({ checks: { boundary: BOUNDARY, pairs: PAIRS }, assertions: ASSERTIONS });
    if (url === "/r/check" && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        // 故意不返回 cjk
        json(evaluateThemeContrast({ light: body.light, dark: body.dark }, PAIRS, BOUNDARY));
      });
      return;
    }
    res.writeHead(404).end();
  });
  try {
    const file = css(
      "old-site",
      twoModes(
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;\n--font-sans: Inter, sans-serif;",
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;\n--font-sans: Inter, sans-serif;"
      )
    );
    const run = await runCli(base, ["check", "--file", file, "--strict"]);
    assert.equal(run.code, 1, "旧站点没判 CJK，strict 必须失败");
    assert.match(run.stdout, /CJK 判定.*站点版本过旧|站点版本过旧.*CJK/);
  } finally {
    await closeServer(server);
  }
});

test("check --lock 把 CJK 回退退化也算漂移", async () => {
  await withFakeSite(async (base) => {
    const subject = css(
      "lock-cjk",
      twoModes(
        "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #ffffff;\n--foreground: #111111;\n--font-sans: Inter, sans-serif;",
        "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #111111;\n--foreground: #ffffff;\n--font-sans: Inter, sans-serif;"
      )
    );
    const digest = (value: unknown) =>
      createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
    const lockFile = join(dir, "theme-lock.json");
    writeFileSync(
      lockFile,
      JSON.stringify({
        slug: "fake",
        themeDigest: digest({ theme: { label: "Fake" }, light: FAKE_LIGHT, dark: FAKE_DARK }),
        assertions: [],
        result: { fails: [], warns: [], unknown: [] },
      }),
      "utf8"
    );

    const strict = await runCli(base, ["check", "--lock", lockFile, "--file", subject, "--strict"]);
    assert.equal(strict.code, 1, strict.stdout);
    assert.ok(strict.stdout.includes("CJK"), strict.stdout);
  });
});

test("check --lock 把新增 unknown 与断言回归也算漂移", async () => {
  await withFakeSite(async (base) => {
    const digest = (value: unknown) =>
      createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
    const themeDigest = digest({ theme: { label: "Fake" }, light: FAKE_LIGHT, dark: FAKE_DARK });

    // unknown 增加：fails 数量仍为 0，旧实现会误报「无漂移」
    const unknownSubject = css(
      "lock-unknown",
      twoModes(
        "--primary: color-mix(in oklch, red 50%, blue);\n--primary-foreground: #ffffff;",
        "--primary: transparent;\n--primary-foreground: #ffffff;"
      )
    );
    const unknownLock = join(dir, "lock-unknown.json");
    writeFileSync(
      unknownLock,
      JSON.stringify({
        slug: "fake",
        themeDigest,
        assertions: [],
        result: { fails: [], warns: [], unknown: [] },
      }),
      "utf8"
    );
    const unknownRun = await runCli(base, [
      "check",
      "--lock",
      unknownLock,
      "--file",
      unknownSubject,
      "--strict",
    ]);
    assert.equal(unknownRun.code, 1, unknownRun.stdout);
    assert.ok(unknownRun.stdout.includes("无法判定"), unknownRun.stdout);

    // 断言回归：规则断言失败也必须算漂移
    const assertionSubject = css(
      "lock-assertion",
      twoModes(
        "--radius: 1rem;\n--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #ffffff;\n--foreground: #111111;",
        "--radius: 1rem;\n--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #111111;\n--foreground: #ffffff;"
      )
    );
    const assertionLock = join(dir, "lock-assertion.json");
    writeFileSync(
      assertionLock,
      JSON.stringify({
        slug: "fake",
        themeDigest,
        assertions: [{ kind: "radius-tier", token: "control", expect: "md" }],
        result: { fails: [], warns: [], unknown: [], assertionFails: [] },
      }),
      "utf8"
    );
    const assertionRun = await runCli(base, [
      "check",
      "--lock",
      assertionLock,
      "--file",
      assertionSubject,
      "--strict",
    ]);
    assert.equal(assertionRun.code, 1, assertionRun.stdout);
    assert.ok(/断言|规则/.test(assertionRun.stdout), assertionRun.stdout);
  });
});

test("init 生成 CSS / AGENTS.md / 锁文件，check --lock 能判漂移", async () => {
  await withFakeSite(async (base) => {
    const root = mkdtempSync(join(tmpdir(), "ztheme-init-"));
    const init = await runCli(base, ["init", "fake", "--dir", root]);
    assert.equal(init.code, 0, init.stdout);
    assert.ok(existsSync(join(root, "ztheme", "fake.css")), "缺 CSS");
    assert.ok(existsSync(join(root, "AGENTS.md")), "缺 AGENTS.md");
    assert.ok(existsSync(join(root, ".ztheme", "theme-lock.json")), "缺锁文件");

    const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
    assert.ok(agents.includes("<!-- ztheme:begin -->"), "缺标记块");
    assert.ok(agents.includes("radius-tier"), "缺断言清单");
    assert.ok(agents.includes("check --file"), "缺验收命令");
    // AGENTS.md 会被提交进仓库：里面不能出现本机绝对路径
    assert.ok(!agents.includes(root), "AGENTS.md 混进了本机绝对路径：" + root);
    assert.ok(agents.includes("ztheme/fake.css"), "验收命令应是相对项目根的路径");

    const lockPath = join(root, ".ztheme", "theme-lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
      themeDigest: string;
      assertions: unknown[];
    };
    assert.ok(lock.themeDigest.length > 8, "digest 太短");
    assert.ok(lock.assertions.length >= 2, "锁文件应记录断言");

    // 无漂移
    const clean = await runCli(base, [
      "check",
      "--lock",
      lockPath,
      "--file",
      join(root, "ztheme", "fake.css"),
    ]);
    assert.equal(clean.code, 0, clean.stdout);
    assert.ok(clean.stdout.includes("无漂移"), clean.stdout);

    // 站点主题变了（伪造 digest）→ 报漂移，--strict 判失败
    lock.themeDigest = "deadbeefdeadbeef";
    writeFileSync(lockPath, JSON.stringify(lock), "utf8");
    const drift = await runCli(base, [
      "check",
      "--lock",
      lockPath,
      "--file",
      join(root, "ztheme", "fake.css"),
      "--strict",
    ]);
    assert.equal(drift.code, 1, drift.stdout);
    assert.ok(drift.stdout.includes("漂移"), drift.stdout);
  });
});

test("init 在支持场景契约的站点写入小节", async () => {
  await withFakeSite(
    async (base) => {
      const root = mkdtempSync(join(tmpdir(), "ztheme-scenes-"));
      const init = await runCli(base, ["init", "fake", "--dir", root]);
      assert.equal(init.code, 0, init.stdout);

      const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
      assert.ok(agents.includes("### 场景契约"), "缺少场景契约小节");
      assert.ok(agents.includes(base + "/r/scenes"), "缺少 /r/scenes 地址");
      assert.ok(agents.includes("marketing"), "缺少示例场景");
    },
    { scenes: true }
  );
});

test("init 在旧站点跳过场景契约小节", async () => {
  await withFakeSite(async (base) => {
    const root = mkdtempSync(join(tmpdir(), "ztheme-no-scenes-"));
    const init = await runCli(base, ["init", "fake", "--dir", root]);
    assert.equal(init.code, 0, init.stdout);

    const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
    assert.ok(!agents.includes("### 场景契约"), "旧站点不应写场景小节");
  });
});
test("audit --explain 没有令牌时明确提示", async () => {
  const root = mkdtempSync(join(tmpdir(), "ztheme-explain-"));
  writeFileSync(
    join(root, "x.tsx"),
    'export const X = () => <div className="bg-[#3b82f6]" />;\n',
    "utf8"
  );

  const res = await runCli("http://127.0.0.1:1", ["audit", root, "--explain"], {
    ZTHEME_TOKEN: "",
  });
  assert.equal(res.code, 2, res.stdout);
  assert.ok(res.stdout.includes("ZTHEME_TOKEN"), res.stdout);
});

test("audit --explain 带令牌把发现发给站点并打印解释", async () => {
  const root = mkdtempSync(join(tmpdir(), "ztheme-explain-ok-"));
  writeFileSync(
    join(root, "x.tsx"),
    'export const X = () => <div className="bg-[#3b82f6]" />;\n',
    "utf8"
  );

  let seen: { auth?: string; body?: { findings?: unknown[] } } = {};
  const { server, base } = await startReachableSite((req, res) => {
    if (req.url === "/api/audit/explain" && req.method === "POST") {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        seen = { auth: req.headers.authorization, body: JSON.parse(raw || "{}") };
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            mode: "findings",
            result: {
              summary: "命中 1 条漂移",
              items: [
                {
                  rule: "no-hardcoded-color",
                  explanation: "硬编码颜色绕过了主题 token。",
                  suggestion: "换成 bg-primary。",
                  confidence: "high",
                },
              ],
            },
          })
        );
      });
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const res = await runCli(base, ["audit", root, "--explain", "--token", "zpat_test"]);
    assert.equal(seen.auth, "Bearer zpat_test", res.stdout);
    assert.ok(Array.isArray(seen.body?.findings), res.stdout);
    assert.ok(res.stdout.includes("命中 1 条漂移"), res.stdout);
    assert.ok(res.stdout.includes("换成 bg-primary"), res.stdout);
  } finally {
    await closeServer(server);
  }
});

test("check --a11y 参数被接受，不再报未知参数", async () => {
  await withFakeSite(async (base) => {
    const result = await runCli(base, ["check", "--a11y", "fake"]);
    assert.notEqual(result.code, 2, result.stdout);
    assert.doesNotMatch(result.stdout, /未知参数 --a11y/);
    assert.match(result.stdout, /站点没有返回 a11y/);
  });
});

test("--file=value 等号形式可用", async () => {
  const file = css(
    "equals-form",
    twoModes("--background: #ffffff; --foreground: #111111;", "--background: #111111; --foreground: #ffffff;")
  );
  const result = await runCli("http://127.0.0.1:1", ["check", `--file=${file}`, "--help"]);
  assert.equal(result.code, 0, result.stdout);
  assert.doesNotMatch(result.stdout, /未知参数/);
});

test("--file 场景下 --rules 缺 slug 在联网前以 2 退出", async () => {
  const file = css(
    "rules-missing-slug",
    twoModes("--background: #ffffff; --foreground: #111111;", "--background: #111111; --foreground: #ffffff;")
  );
  const result = await runCli("http://127.0.0.1:1", ["check", "--file", file, "--rules"]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /显式 slug/);
});

test("add 拒绝路径穿越 slug，且在联网前退出", async () => {
  const result = await runCli("http://127.0.0.1:1", ["add", "../evil"]);
  assert.equal(result.code, 2, result.stdout);
  assert.match(result.stdout, /slug 非法/);
});

test("audit --theme 站点不可达时只关闭建议，不阻断扫描", async () => {
  const root = mkdtempSync(join(tmpdir(), "ztheme-audit-offline-"));
  writeFileSync(
    join(root, "page.tsx"),
    'export function Page() { return <div className="bg-[#3b82f6]" />; }\n',
    "utf8"
  );
  const result = await runCli("http://127.0.0.1:1", [
    "audit",
    root,
    "--theme",
    "modern-minimal",
    "--json",
  ]);
  assert.equal(result.code, 0, result.stdout);
  assert.match(result.stdout, /"summary"/);
});

test("规则断言缺失时不打印『对比度全部达标』，strict 判失败", async () => {
  await withFakeSite(
    async (base) => {
      const file = css(
        "missing-assertions",
        twoModes(
          "--background: #ffffff; --foreground: #111111;",
          "--background: #111111; --foreground: #ffffff;"
        )
      );
      const result = await runCli(base, [
        "check",
        "--file",
        file,
        "--rules",
        "fake",
        "--strict",
      ]);
      assert.equal(result.code, 1, result.stdout);
      assert.match(result.stdout, /未返回 assertionResults/);
      assert.doesNotMatch(result.stdout, /对比度全部达标/);
    },
    { omitAssertionResults: true }
  );
});

test("add 默认不覆盖已有 CSS，--force 才覆盖", async () => {
  await withFakeSite(async (base) => {
    const out = mkdtempSync(join(tmpdir(), "ztheme-add-"));
    const first = await runCli(base, ["add", "fake", "--out", out]);
    assert.equal(first.code, 0, first.stdout);

    const second = await runCli(base, ["add", "fake", "--out", out]);
    assert.equal(second.code, 2, second.stdout);
    assert.match(second.stdout, /--force/);

    const forced = await runCli(base, ["add", "fake", "--out", out, "--force"]);
    assert.equal(forced.code, 0, forced.stdout);
  });
});

test("init 默认不覆盖已有 CSS，--force 才覆盖；slug 不允许路径穿越", async () => {
  await withFakeSite(async (base) => {
    const root = mkdtempSync(join(tmpdir(), "ztheme-init-"));
    const first = await runCli(base, ["init", "fake", "--dir", root]);
    assert.equal(first.code, 0, first.stdout);

    const second = await runCli(base, ["init", "fake", "--dir", root]);
    assert.equal(second.code, 2, second.stdout);
    assert.match(second.stdout, /--force/);

    const forced = await runCli(base, ["init", "fake", "--dir", root, "--force"]);
    assert.equal(forced.code, 0, forced.stdout);
  });

  const malicious = await runCli("http://127.0.0.1:1", ["init", "../evil"]);
  assert.equal(malicious.code, 2, malicious.stdout);
  assert.match(malicious.stdout, /slug 非法/);
});

test("check --lock --file <目录> 会逐文件比对，不再 EISDIR", async () => {
  await withFakeSite(async (base) => {
    const root = mkdtempSync(join(tmpdir(), "ztheme-lock-dir-"));
    const body = twoModes(
      "--primary: #111111;\n--primary-foreground: #ffffff;\n--background: #ffffff;\n--foreground: #111111;",
      "--primary: #ffffff;\n--primary-foreground: #111111;\n--background: #111111;\n--foreground: #ffffff;"
    );
    writeFileSync(join(root, "a.css"), body, "utf8");
    writeFileSync(join(root, "b.css"), body, "utf8");

    const digest = (value: unknown) =>
      createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
    const lockFile = join(root, "theme-lock.json");
    writeFileSync(
      lockFile,
      JSON.stringify({
        slug: "fake",
        themeDigest: digest({ theme: { label: "Fake" }, light: FAKE_LIGHT, dark: FAKE_DARK }),
        assertions: [],
        result: { fails: [], warns: [], unknown: [] },
      }),
      "utf8"
    );

    const result = await runCli(base, [
      "check",
      "--lock",
      lockFile,
      "--file",
      root,
      "--strict",
    ]);
    assert.equal(result.code, 0, result.stdout);
    assert.match(result.stdout, /a\.css/);
    assert.match(result.stdout, /b\.css/);
    assert.match(result.stdout, /无漂移/);
  });
});
