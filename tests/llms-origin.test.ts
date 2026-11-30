import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("配置了站点地址时，llms.txt 使用配置值而不是请求 Host", async () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://ztheme.example.com";

  try {
    const { GET } = await import("../app/llms.txt/route");
    const response = await GET();
    const body = await response.text();

    assert.ok(body.includes("https://ztheme.example.com"), body.slice(0, 200));
    assert.ok(
      body.includes("npx shadcn add https://ztheme.example.com/r/scenes/marketing"),
      "llms.txt 应给出已联调通过的营销场景安装命令"
    );
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});

test("没配置站点地址时回退到 SITE_URL，不信任 Host 头", () => {
  // 独立进程：SITE_URL 在模块加载时求值，避免同文件内的模块缓存干扰
  const script = [
    'import("./app/llms.txt/route.ts").then(async ({ GET }) => {',
    "  const body = await (await GET()).text();",
    "  process.stdout.write(JSON.stringify({",
    '    usesFallback: body.includes("http://localhost:3001"),',
    '    trustsHost: body.includes("evil.example"),',
    "  }));",
    "});",
  ].join("\n");

  const result = spawnSync(process.execPath, ["--import", "tsx", "-e", script], {
    cwd: process.cwd(),
    env: { ...process.env, NEXT_PUBLIC_SITE_URL: "", BASE_URL: "" },
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout.trim().split("\n").at(-1) ?? "{}");
  assert.equal(parsed.usesFallback, true, result.stdout);
  assert.equal(parsed.trustsHost, false, result.stdout);
});
