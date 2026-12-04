import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { isRedistributableLicense } from "@/utils/license-id";

const SCRIPT = join(process.cwd(), "scripts", "export-presets.ts");
const LEDGER = JSON.parse(
  readFileSync(join(process.cwd(), "data", "preset-licenses.json"), "utf8")
) as { items: Record<string, { license?: string }> };

function run(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", SCRIPT, ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
}

test("不给 --out 时报用法并退出 2，不会往仓里写东西", () => {
  const result = run([]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--out/);
});

test("只导出 SPDX 许可的预设，被跳过的写进 skipped 而不是静默消失", () => {
  const out = mkdtempSync(join(tmpdir(), "ztheme-export-"));
  const result = run(["--out", out]);
  assert.equal(result.status, 0, result.stderr);

  const manifest = JSON.parse(readFileSync(join(out, "MANIFEST.json"), "utf8")) as {
    count: number;
    skippedCount: number;
    items: { slug: string; license: string; file: string }[];
    skipped: { slug: string; license: string; reason: string }[];
  };

  const redistributable = Object.entries(LEDGER.items)
    .filter(([, entry]) => isRedistributableLicense(entry.license))
    .map(([slug]) => slug);

  assert.equal(manifest.count, redistributable.length, "数量应与台账里 SPDX 条数一致");
  assert.equal(manifest.items.length, manifest.count);
  assert.equal(manifest.skippedCount, manifest.skipped.length);
  assert.ok(manifest.skipped.length > 0, "应至少有 6 套 unknown 被跳过");
  for (const item of manifest.skipped) {
    assert.equal(item.license, "unknown", item.slug);
    assert.ok(item.reason.length > 0, item.slug);
  }

  // 目录里只有这些文件，且每套都能被 JSON.parse
  const files = readdirSync(join(out, "presets")).sort();
  assert.deepEqual(
    files,
    manifest.items.map((item) => item.slug + ".json").sort()
  );
  const sample = JSON.parse(readFileSync(join(out, manifest.items[0].file), "utf8")) as {
    name: string;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  assert.ok(sample.name.length > 0);
  assert.ok(Object.keys(sample.light).length > 0);
  assert.ok(Object.keys(sample.dark).length > 0);

  // 已知的两套强命中都应是 SPDX（catppuccin MIT、retro-arcade MIT）
  for (const slug of ["catppuccin", "retro-arcade"]) {
    assert.ok(
      manifest.items.some((item) => item.slug === slug),
      slug + " 应可再分发"
    );
  }
  // unknown 的 6 套不能出现在导出物里
  for (const slug of ["claude", "doom-64", "supabase", "t3-chat", "twitter", "vercel"]) {
    assert.equal(existsSync(join(out, "presets", slug + ".json")), false, slug + " 不应被导出");
  }
});
