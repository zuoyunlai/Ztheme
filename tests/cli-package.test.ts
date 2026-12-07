import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import test from "node:test";

const CLI_DIR = join(process.cwd(), "cli");

test("cli 包会发布它自己 import 的每个本地模块", () => {
  const localImports = new Set<string>();
  const visited = new Set<string>();
  const pending = ["ztheme.mjs"];

  while (pending.length) {
    const file = pending.shift()!;
    if (visited.has(file)) continue;
    visited.add(file);

    const absolute = join(CLI_DIR, file);
    assert.ok(existsSync(absolute), file + " 被 import，但文件不存在");
    const source = readFileSync(absolute, "utf8");
    const imports = source.matchAll(/\b(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g);
    for (const match of imports) {
      const imported = relative(CLI_DIR, resolve(dirname(absolute), match[1]!))
        .split(sep)
        .join("/");
      localImports.add(imported);
      pending.push(imported);
    }
  }

  assert.ok(localImports.has("upgrade.mjs"), "从 ztheme.mjs 的依赖图应能到达 upgrade.mjs");

  const pkg = JSON.parse(readFileSync(join(CLI_DIR, "package.json"), "utf8")) as {
    files: string[];
  };
  assert.ok(pkg.files.includes("upgrade.mjs"), "upgrade.mjs 算法模块必须入包");

  for (const file of localImports) {
    const covered = pkg.files.some((entry) => {
      const normalized = entry.replace(/\\/g, "/").replace(/\/$/, "");
      return file === normalized || file.startsWith(normalized + "/");
    });
    assert.ok(
      covered,
      file +
        " 在 ztheme.mjs 的本地依赖图里，但不在 package.json 的 files 覆盖范围内，发版后会缺文件"
    );
  }
});
