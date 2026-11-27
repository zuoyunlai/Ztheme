import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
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

/**
 * 起一个假站点：只提供 CLI 需要的三个端点。
 *
 * 判定直接复用线上同一份 utils/contrast-check.ts —— 这不是「用实现测实现」，
 * 而是把 CLI 的行为锁在契约上：CLI 不许自带算法，必须把变量交给 /r/check。
 */
async function withFakeSite(fn: (base: string) => Promise<void>) {
  const server = createServer((req, res) => {
    const url = req.url ?? "";
    const json = (data: unknown) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url === "/r/themes/registry.json") return json({ items: [{ name: "fake" }] });
    if (url === "/r/themes/fake/rules") return json({ checks: { boundary: BOUNDARY, pairs: PAIRS } });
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
      assert.ok(stdout.includes("primary/primary-foreground=1.61"), name + " 应报出 1.61");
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
    assert.ok(stdout.includes("primary/primary-foreground=1.61"), "缺分号不该丢变量");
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
