import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { POST } from "../app/r/check/route";
import { verifyTheme } from "../utils/theme-verified";
import { defaultPresets } from "../utils/theme-presets";
import { PRESET_CHECKS } from "../utils/preset-rules";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function check(body: unknown) {
  return POST(
    new Request("http://localhost/r/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

/**
 * 跨端一致性契约：CLI 走 /r/check，审计页/徽章走 verifyTheme。
 * 同一份 styles 在两条路径上的对比度与 CJK 结论必须相同，否则又会分叉。
 */
test("预设主题：/r/check 与 verifyTheme 的对比度、CJK 结论一致", async () => {
  for (const slug of ["modern-minimal", "bold-tech", "vintage-paper"]) {
    const styles = defaultPresets[slug]!.styles;
    const verified = verifyTheme(slug, slug, styles as never);
    const res = await check({ light: styles.light, dark: styles.dark });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.fails, verified.contrast.fails, slug + " fails 分叉");
    assert.deepEqual(body.unknown, verified.contrast.unknown, slug + " unknown 分叉");
    assert.equal(body.cjk.ok, verified.cjk.ok, slug + " cjk 分叉");
  }
});

test("失败与无法判定的 fixture 也一致", async () => {
  const light = {
    background: "#ffffff",
    foreground: "#777777",
    primary: "#cccccc",
    "primary-foreground": "#dddddd",
    "font-sans": 'Inter, "PingFang SC", sans-serif',
    "font-serif": 'Lora, "Songti SC", serif',
  };
  const dark = {
    background: "#000000",
    foreground: "#eeeeee",
    primary: "color-mix(in oklab, red 50%, blue)",
    "primary-foreground": "#ffffff",
    "font-sans": 'Inter, "PingFang SC", sans-serif',
    "font-serif": 'Lora, "Songti SC", serif',
  };
  const verified = verifyTheme("modern-minimal", "x", { light, dark } as never);
  const res = await check({ light, dark });
  const body = await res.json();
  assert.deepEqual(body.fails, verified.contrast.fails);
  assert.deepEqual(body.unknown, verified.contrast.unknown);
  assert.ok(body.fails.length > 0 || body.unknown.length > 0, "fixture 应真的触发问题");
});

/**
 * 三处一致：同一个 fixture 分别走 utils（verifyTheme）、/r/check、CLI。
 *
 * CLI 的判定本来就走 HTTP 到 /r/check，如果不测试，CLI 的参数拼装、
 * CSS 变量解析或输出过滤出错时，用户看到的结论会与站点悄悄分叉。
 * 这里起一个本地 stub 站点，把三条腿放在同一份颜色上比对。
 */
test("CLI 与 utils、/r/check 对同一 fixture 给出一致结论", async () => {
  const fixture = {
    light: {
      background: "#ffffff",
      foreground: "#777777",
      card: "#ffffff",
      "card-foreground": "#777777",
      popover: "#ffffff",
      "popover-foreground": "#777777",
      primary: "#cccccc",
      "primary-foreground": "#dddddd",
      secondary: "#eeeeee",
      "secondary-foreground": "#ffffff",
    },
    dark: {
      background: "#000000",
      foreground: "#eeeeee",
      card: "#000000",
      "card-foreground": "#eeeeee",
      popover: "#000000",
      "popover-foreground": "#eeeeee",
      primary: "color-mix(in oklab, red 50%, blue)",
      "primary-foreground": "#ffffff",
      secondary: "#111111",
      "secondary-foreground": "#222222",
    },
  };

  const verified = verifyTheme("modern-minimal", "fixture", fixture as never);
  const direct = (await (await check(fixture)).json()) as { fails: string[]; unknown: string[] };

  const dir = mkdtempSync(join(tmpdir(), "ztheme-cross-"));
  const cssFile = join(dir, "globals.css");
  const declarations = (vars: Record<string, string>) =>
    Object.entries(vars)
      .map(([key, value]) => `  --${key}: ${value};`)
      .join("\n");
  writeFileSync(
    cssFile,
    `:root {\n${declarations(fixture.light)}\n}\n\n.dark {\n${declarations(fixture.dark)}\n}\n`
  );

  const stub = await startStub();
  try {
    const result = await runCli(["check", "--file", cssFile], stub.base);
    assert.equal(result.status, 0, result.stderr || result.stdout);

    const cliFails = result.stdout
      .split(/\r?\n/)
      .filter((line) => line.startsWith("  × "))
      .map((line) => line.slice(4));
    const cliUnknown = result.stdout
      .split(/\r?\n/)
      .filter((line) => line.startsWith("  ? "))
      .map((line) => line.slice(4));

    assert.ok(cliFails.length > 0, "fixture 应触发对比度失败：" + result.stdout);
    assert.ok(cliUnknown.length > 0, "fixture 应触发无法判定：" + result.stdout);

    // 三处结论按集合比较，顺序不参与契约
    assert.deepEqual(cliFails.sort(), [...verified.contrast.fails].sort(), "CLI 与 utils 分叉");
    assert.deepEqual(cliUnknown.sort(), [...verified.contrast.unknown].sort(), "CLI 与 utils 分叉");
    assert.deepEqual([...direct.fails].sort(), cliFails, "CLI 与 /r/check 分叉");
    assert.deepEqual([...direct.unknown].sort(), cliUnknown, "CLI 与 /r/check 分叉");
  } finally {
    await stub.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** 本地假站点：只实现 check 所需的三条端点，判定转发给真实 /r/check 处理函数。 */
async function startStub(): Promise<{ base: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    try {
      if (req.method === "POST" && req.url === "/r/check") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const response = await POST(
          new Request("http://localhost/r/check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: Buffer.concat(chunks).toString("utf8"),
          })
        );
        res.writeHead(response.status, { "content-type": "application/json" });
        res.end(await response.text());
        return;
      }
      if (req.url === "/r/themes/registry.json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ items: [{ name: "modern-minimal" }] }));
        return;
      }
      if (req.url === "/r/themes/modern-minimal/rules") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ checks: PRESET_CHECKS }));
        return;
      }
      res.writeHead(404);
      res.end();
    } catch (error) {
      res.writeHead(500);
      res.end(String(error));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => {
      server.closeAllConnections?.();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** 必须用异步 spawn：spawnSync 会卡住事件循环，本地 stub 无法响应。 */
function runCli(
  args: string[],
  base: string
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, "cli", "ztheme.mjs"), ...args], {
      env: { ...process.env, ZTHEME_BASE: base },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    const watchdog = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("close", (status) => {
      clearTimeout(watchdog);
      resolve({ status, stdout, stderr });
    });
  });
}

test("/r/check 增补 byTier 与 advisory，三桶格式不变", async () => {
  const res = await check({
    light: {
      background: "#ffffff",
      foreground: "#111111",
      primary: "#555555",
      "primary-foreground": "#777777",
      input: "#eeeeee",
    },
  });
  const body = (await res.json()) as {
    fails: string[];
    warns: string[];
    unknown: string[];
    byTier: { text: { fails: string[] }; control: { fails: string[] } };
    advisory: { id: string; outcome: string }[];
  };
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(body.fails) && Array.isArray(body.warns) && Array.isArray(body.unknown));
  assert.ok(body.byTier, "响应应带 byTier");
  assert.ok(Array.isArray(body.byTier.text.fails) && Array.isArray(body.byTier.control.fails));
  assert.ok(Array.isArray(body.advisory), "响应应带 advisory");
  assert.ok(
    body.advisory.every((item) => typeof item.id === "string" && typeof item.outcome === "string"),
    "advisory 每条都要有 id 与 outcome"
  );
  // 白底浅灰主色：控件级失败应落在 control 桶，不该混进 text
  assert.equal(body.byTier.control.fails.length, 1, body.byTier.control.fails.join("；"));
  assert.equal(body.byTier.text.fails.length, 0, body.byTier.text.fails.join("；"));
});
