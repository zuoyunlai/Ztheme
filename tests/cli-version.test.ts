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
