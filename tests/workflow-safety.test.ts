import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const WORKFLOW = ".github/workflows/ztheme-audit.yml";

test("可复用工作流不把 inputs.path 直接拼进 shell", () => {
  const text = readFileSync(WORKFLOW, "utf8");

  assert.ok(text.includes("SCAN_PATH: ${{ inputs.path }}"), "path 应通过 env 传入");
  assert.equal(
    text.includes('audit "${{ inputs.path }}"'),
    false,
    "run 里不应直接插值 GitHub expression"
  );
});

test("CLI 版本在 package.json / README / workflow 三处一致", () => {
  const pkg = JSON.parse(readFileSync("cli/package.json", "utf8")) as {
    version: string;
  };
  const readme = readFileSync("cli/README.md", "utf8");
  const workflow = readFileSync(WORKFLOW, "utf8");

  const readmeVersions = readme
    .split("\n")
    // 发布/撤包示例故意使用别的版本号，不属于当前固定版本
    .filter((line) => !/npm (?:un)?publish/.test(line))
    .flatMap((line) =>
      [...line.matchAll(/ztheme-cli@(\d+\.\d+\.\d+)/g)].map((match) => match[1])
    );
  const workflowVersions = [
    ...workflow.matchAll(/ztheme-cli@(\d+\.\d+\.\d+)/g),
  ].map((match) => match[1]);

  assert.ok(readmeVersions.length > 0, "README 应至少出现一次带版本号的命令");
  assert.ok(workflowVersions.length > 0, "workflow 应固定一个 CLI 版本");
  for (const version of [...readmeVersions, ...workflowVersions]) {
    assert.equal(version, pkg.version);
  }
});
