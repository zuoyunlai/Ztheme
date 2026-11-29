import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const SCAN_SCRIPT = join(process.cwd(), "scripts", "i18n-scan.mjs");

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "i18n-scan-"));
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(
    join(root, "scripts", "i18n-allowlist.json"),
    JSON.stringify({ terms: [], pathIgnore: [], lineSkip: [] }),
    "utf8"
  );
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return root;
}

function run(root: string, args: string[] = []) {
  return spawnSync(process.execPath, [SCAN_SCRIPT, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

test("跨行 JSX 文本也会被识别为英文文案", () => {
  const root = fixture({
    "app/page.tsx": `export default function Page() {
  return (
    <p>
      Welcome to Ztheme
    </p>
  );
}
`,
  });

  const result = run(root, ["--strict"]);

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.ok(result.stdout.includes("Welcome to Ztheme"), result.stdout);
});

test("一个文件都没扫描到时严格退出，而不是假绿", () => {
  const root = fixture({});

  const result = run(root, ["--strict"]);

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, /没有扫描到|0 个文件/);
});
