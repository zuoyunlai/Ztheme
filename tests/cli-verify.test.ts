import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import test from "node:test";

/**
 * ztheme verify（契约 V3）的 CLI 行为锁。
 *
 * 用假站点复刻 /r/themes/<slug>/verified、/r/themes/<slug>、/r/check 三个端点，
 * 验证「拉取 + 复算」双步骤的四种裁决：
 *   一致且通过 → PASS(0)；一致但站点结论为未通过 → FAIL(1)；
 *   结论与复算不一致 → FAIL(1)（陈旧契约）；404 无 --allow-missing → 报错。
 * CLI 不许自带判定算法：假站点的 /r/check 用与线上同一份 utils/contrast-check 计算。
 */
import { evaluateThemeContrast, type ContrastPair } from "../utils/contrast-check";

const PAIRS: ContrastPair[] = [
  ["foreground", "background", 4.5],
  ["card-foreground", "card", 4.5],
];
const BOUNDARY = 2.6;

const LIGHT = { background: "#ffffff", foreground: "#111111", card: "#ffffff", "card-foreground": "#111111" };
const DARK = { background: "#111111", foreground: "#ffffff", card: "#1b1b1b", "card-foreground": "#ffffff" };

type SiteOptions = {
  /** published.ok 与实际令牌解耦：true=发布的是通过结论，false=发布的是失败结论 */
  publishedOk: boolean;
  /** 用低对比令牌替换默认令牌（复算也会失败，用于「结论=复算=未通过」路径） */
  lowContrast?: boolean;
  /** 是否发布 verified 结论（404 路径） */
  publish?: boolean;
  /** published.contrast.fails 内容（展示字段，参与一致性比较的只有长度） */
  publishedFails?: string[];
};

async function withFakeSite(fn: (base: string) => Promise<void>, options: SiteOptions) {
  const server = createServer((req, res) => {
    const url = req.url ?? "";
    const json = (data: unknown, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/fake") {
      const light = options.lowContrast
        ? { background: "#eeeeee", foreground: "#aaaaaa", card: "#eeeeee", "card-foreground": "#999999" }
        : LIGHT;
      const dark = options.lowContrast
        ? { background: "#111111", foreground: "#777777", card: "#1b1b1b", "card-foreground": "#888888" }
        : DARK;
      return json({
        name: "Fake",
        cssVars: { theme: { radius: "0.375rem" }, light, dark },
      });
    }
    if (url === "/r/themes/fake/verified") {
      if (!options.publish) return json({ error: "not_found" }, 404);
      const light = options.lowContrast
        ? { background: "#eeeeee", foreground: "#aaaaaa", card: "#eeeeee", "card-foreground": "#999999" }
        : LIGHT;
      const dark = options.lowContrast
        ? { background: "#111111", foreground: "#777777", card: "#1b1b1b", "card-foreground": "#888888" }
        : DARK;
      // 默认让发布结论与复算同源；只有显式给 publishedFails 时才用假数据。
      const fails =
        options.publishedFails ??
        (options.lowContrast
          ? evaluateThemeContrast({ light, dark }, PAIRS, BOUNDARY).fails
          : []);
      return json({
        schema: "ztheme.verified/1",
        slug: "fake",
        ok: options.publishedOk,
        badgeState: options.publishedOk ? "verified" : "failing",
        contrast: { fails, unknown: [] },
      });
    }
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

function runCli(base: string, args: string[]): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["cli/ztheme.mjs", ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ZTHEME_BASE: base },
    });
    let output = "";
    child.stdout.on("data", (c) => (output += c));
    child.stderr.on("data", (c) => (output += c));
    const watchdog = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("close", (code) => {
      clearTimeout(watchdog);
      resolve({ code, output });
    });
  });
}

test("verify：结论与复算一致且通过 → PASS，退出 0", async () => {
  await withFakeSite(async (base) => {
    const { code, output } = await runCli(base, ["verify", "fake"]);
    assert.equal(code, 0, output);
    assert.match(output, /PASS fake/);
    assert.match(output, /结论与复算一致/);
  }, { publishedOk: true, publish: true });
});

test("verify：结论为未通过（复算一致）→ FAIL，退出 1，列出失败配对", async () => {
  await withFakeSite(async (base) => {
    const { code, output } = await runCli(base, ["verify", "fake"]);
    assert.equal(code, 1, output);
    assert.match(output, /站点结论为未通过/);
    assert.match(output, /fails=3/);
  }, {
    publishedOk: false,
    publish: true,
    lowContrast: true,
  });
});

test("verify：发布结论与复算不一致 → FAIL（陈旧契约）", async () => {
  // 发布 ok=true，但把 fails 篡改成非空 → 一致性判断 fail
  await withFakeSite(async (base) => {
    const { code, output } = await runCli(base, ["verify", "fake"]);
    assert.equal(code, 1, output);
    assert.match(output, /结论与复算不一致/);
  }, { publishedOk: true, publish: true, publishedFails: ["tampered"] });
});

test("verify：404 无 --allow-missing → 报错退出非 0", async () => {
  await withFakeSite(async (base) => {
    const { code, output } = await runCli(base, ["verify", "fake"]);
    assert.notEqual(code, 0, output);
    assert.match(output, /已发布验证结论/);
  }, { publishedOk: true, publish: false });
});

test("verify：404 带 --allow-missing → SKIP 退出 0", async () => {
  await withFakeSite(async (base) => {
    const { code, output } = await runCli(base, ["verify", "fake", "--allow-missing"]);
    assert.equal(code, 0, output);
    assert.match(output, /SKIP fake/);
  }, { publishedOk: true, publish: false });
});
