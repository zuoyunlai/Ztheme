import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const SCRIPT = join(process.cwd(), "scripts", "check-preset-licenses.mjs");

type Ledger = {
  schemaVersion?: number;
  verifiedAt?: string;
  items: Record<string, unknown>;
};

function run(items: Ledger["items"], slugs: string[], overrides: Partial<Ledger> = {}) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-licenses-"));
  const ledgerPath = join(root, "preset-licenses.json");
  const indexPath = join(root, "preset-index.json");
  writeFileSync(
    ledgerPath,
    JSON.stringify({
      schemaVersion: 1,
      verifiedAt: "2026-12-04",
      items,
      ...overrides,
    }),
    "utf8"
  );
  writeFileSync(
    indexPath,
    JSON.stringify({ count: slugs.length, items: slugs.map((slug) => ({ slug })) }),
    "utf8"
  );
  return spawnSync(process.execPath, [SCRIPT, "--ledger", ledgerPath, "--index", indexPath], {
    encoding: "utf8",
  });
}

const entry = (license: string, source = "") => ({ license, source });

test("全覆盖时通过，unknown 与 OR 表达式都算合法", () => {
  const result = run(
    {
      "modern-minimal": entry("Apache-2.0"),
      catppuccin: entry("unknown", "https://github.com/catppuccin/catppuccin"),
      dual: entry("MIT OR Apache-2.0"),
    },
    ["modern-minimal", "catppuccin", "dual"]
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /3 套/);
  assert.match(result.stdout, /SPDX 2/);
  assert.match(result.stdout, /unknown 1/);
});

test("预设存在但台账缺条目 → 红，并点名 slug", () => {
  const result = run({ "modern-minimal": entry("Apache-2.0") }, ["modern-minimal", "graphite"]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /graphite/);
  assert.match(result.stderr, /没有条目/);
});

test("台账有孤儿条目（预设已改名/删除）→ 红", () => {
  const result = run(
    { "modern-minimal": entry("Apache-2.0"), "renamed-old": entry("Apache-2.0") },
    ["modern-minimal"]
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /renamed-old/);
  assert.match(result.stderr, /没有这个预设/);
});

test("非法许可（自由文本 / 未收录标识符）→ 红", () => {
  const result = run(
    { "modern-minimal": entry("Proprietary"), graphite: entry("Apache 2.0") },
    ["modern-minimal", "graphite"]
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /modern-minimal[\s\S]*SPDX/);
  assert.match(result.stderr, /graphite[\s\S]*SPDX/);
});

test("source 既不是空串也不是 URL → 红", () => {
  const result = run({ "modern-minimal": entry("Apache-2.0", "github.com/foo") }, [
    "modern-minimal",
  ]);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /source/);
});

test("多余字段与缺字段都 → 红", () => {
  const result = run(
    {
      "modern-minimal": { license: "Apache-2.0" },
      graphite: { license: "Apache-2.0", source: "", author: "someone" },
    },
    ["modern-minimal", "graphite"]
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /modern-minimal：缺少 source/);
  assert.match(result.stderr, /graphite：多余字段 author/);
});

test("schemaVersion 或 verifiedAt 不合规 → 红", () => {
  const result = run({ "modern-minimal": entry("Apache-2.0") }, ["modern-minimal"], {
    schemaVersion: 2,
    verifiedAt: "2026/12/04",
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /schemaVersion/);
  assert.match(result.stderr, /verifiedAt/);
});

test("provenance 指向语料里真实存在的上游时通过", () => {
  const result = run(
    {
      "modern-minimal": {
        license: "MIT",
        source: "https://ethanschoonover.com/solarized",
        provenance: { upstream: "solarized", chromaticHits: 11, checkedAt: "2026-12-04" },
      },
    },
    ["modern-minimal"]
  );

  assert.equal(result.status, 0, result.stderr);
});

test("provenance 指向语料里不存在的上游 → 红（防止手写个上游名糊过去）", () => {
  const result = run(
    {
      "modern-minimal": {
        license: "MIT",
        source: "",
        provenance: { upstream: "some-private-palette" },
      },
    },
    ["modern-minimal"]
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /不在语料里/);
});

test("provenance 多余字段 / chromaticHits 非整数 / checkedAt 格式错 → 红", () => {
  const result = run(
    {
      a: { license: "MIT", source: "", provenance: { upstream: "nord", extra: 1 } },
      b: { license: "MIT", source: "", provenance: { upstream: "nord", chromaticHits: "6" } },
      c: { license: "MIT", source: "", provenance: { upstream: "nord", checkedAt: "12/04" } },
    },
    ["a", "b", "c"]
  );

  assert.equal(result.status, 1);
  assert.match(result.stderr, /a：provenance 多余字段 extra/);
  assert.match(result.stderr, /b：provenance\.chromaticHits 必须是整数/);
  assert.match(result.stderr, /c：provenance\.checkedAt 必须是 YYYY-MM-DD/);
});
