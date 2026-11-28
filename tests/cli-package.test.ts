import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const CLI_DIR = join(process.cwd(), "cli");

test("cli 包会发布它自己 import 的每个本地模块", () => {
  const source = readFileSync(join(CLI_DIR, "ztheme.mjs"), "utf8");
  const localImports = new Set(
    [...source.matchAll(/from\s+["']\.\/([\w-]+\.mjs)["']/g)].map((match) => match[1])
  );
  assert.ok(localImports.has("upgrade.mjs"), "ztheme.mjs 应当 import upgrade.mjs");

  const pkg = JSON.parse(readFileSync(join(CLI_DIR, "package.json"), "utf8")) as {
    files: string[];
  };
  for (const file of localImports) {
    assert.ok(
      pkg.files.includes(file),
      file + " 被 ztheme.mjs import，但不在 package.json 的 files 里，发版后会缺文件"
    );
  }
});
