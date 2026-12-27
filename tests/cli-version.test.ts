import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CLI_VERSION } from "../lib/cli-version";

test("站点侧 CLI 版本与 cli/package.json 一致", () => {
  const pkg = JSON.parse(readFileSync(join(process.cwd(), "cli", "package.json"), "utf8")) as {
    version: string;
  };
  assert.equal(CLI_VERSION, pkg.version);
});

test("CLI 版本是三段式语义版本", () => {
  assert.match(CLI_VERSION, /^\d+\.\d+\.\d+$/);
});

test("根 README 的 CLI 版本与默认站点不再漂移", () => {
  const readme = readFileSync(join(process.cwd(), "README.md"), "utf8");
  const versions = [...readme.matchAll(/ztheme-cli@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
  assert.ok(versions.length > 0, "README 里应有可复制的 CLI 命令");
  for (const version of versions) {
    assert.equal(version, CLI_VERSION);
  }
  assert.match(readme, /默认连接线上站点 `https:\/\/www\.ztheme\.com\.cn`/);
  assert.doesNotMatch(readme, /默认连接 `http:\/\/localhost:3001`/);
});
