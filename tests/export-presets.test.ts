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
    items: { slug: string; license: string; files: { flat: string; css: string; registry: string } }[];
    skipped: { slug: string; license: string; reason: string }[];
  };

  const redistributable = Object.entries(LEDGER.items)
    .filter(([, entry]) => isRedistributableLicense(entry.license))
    .map(([slug]) => slug);

  assert.equal(manifest.count, redistributable.length, "数量应与台账里 SPDX 条数一致");
  assert.equal(manifest.items.length, manifest.count);
  assert.equal(manifest.skippedCount, manifest.skipped.length);
  // 2026-12-04 去品牌化改名后，42 套全部为 SPDX 许可：skipped 应为空
  assert.deepEqual(manifest.skipped, [], "改名后不应再有被跳过的预设");

  // 每套三种产物，文件名与 MANIFEST 一一对应
  const files = readdirSync(join(out, "presets")).sort();
  const expected = manifest.items
    .flatMap((item) => [item.files.flat, item.files.css, item.files.registry])
    .map((rel) => rel.replace(/^presets\//, ""))
    .sort();
  assert.deepEqual(files, expected);

  const first = manifest.items[0]!;
  const flatDoc = JSON.parse(readFileSync(join(out, first.files.flat), "utf8")) as {
    name: string;
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  assert.ok(flatDoc.name.length > 0);
  assert.ok(Object.keys(flatDoc.light).length > 0);
  assert.ok(Object.keys(flatDoc.dark).length > 0);

  const css = readFileSync(join(out, first.files.css), "utf8");
  assert.match(css, /--background:/, "css 里应有 CSS 变量");
  assert.match(css, /oklch\(/, "css 默认用 oklch（与编辑器一致）");

  const registry = JSON.parse(readFileSync(join(out, first.files.registry), "utf8")) as {
    name: string;
    type: string;
    cssVars: { light: Record<string, string>; dark: Record<string, string> };
  };
  assert.equal(registry.name, first.slug, "registry item 的 name 必须是 slug");
  assert.equal(registry.type, "registry:style");
  assert.ok(Object.keys(registry.cssVars.light).length > 0);

  // 已知的两套强命中都应是 SPDX（catppuccin MIT、retro-arcade MIT）
  for (const slug of ["catppuccin", "retro-arcade"]) {
    assert.ok(
      manifest.items.some((item) => item.slug === slug),
      slug + " 应可再分发"
    );
  }
  // 旧品牌 slug 不能再作为文件名出现（历史链接走 alias，导出物只认新名字）
  for (const slug of ["claude", "doom-64", "supabase", "t3-chat", "twitter", "vercel"]) {
    assert.equal(existsSync(join(out, "presets", slug + ".json")), false, slug + " 是旧名，不应被导出");
  }
});
