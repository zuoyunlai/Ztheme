#!/usr/bin/env node
/**
 * verify 与 CI 的门禁清单一致性检查。
 *
 * 背景：`npm run verify` 是一条门禁链（现 27 项），CI 为了逐项定位又手写了一份清单。
 * 新增门禁只改一处时，本地绿 CI 红（或反过来）只能靠人记得同步。
 * 这里只做一致性校验，不接管执行顺序——CI 仍保留具名步骤。
 *
 * 用法：npm run check:verify-parity
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const verify = String(pkg.scripts?.verify ?? "");
const ci = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8")
  // 只看 verify job（build job 的 npm run build / start 不属于门禁）
  .split(/\n {2}build:/)[0];

const CMD_RE = /npm run ([a-zA-Z0-9:_-]+)((?: -- [^"'\n&]+)?)/g;

function collect(text) {
  const out = new Set();
  // 注释里的示例命令（如「串成一条 npm run verify 时」）不是门禁
  const code = text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  for (const match of code.matchAll(CMD_RE)) {
    out.add(match[1] + (match[2] ? " " + match[2].trim().replace(/^--\s*/, "--") : ""));
  }
  return out;
}

const verifySet = collect(verify);
const ciSet = collect(ci);

// CI 专属的准备步骤：registry 产物是 check:presets 的输入，不属于 verify 链。
const CI_ONLY = new Set(["generate-theme-registry"]);

const missingInCi = [...verifySet].filter((cmd) => !ciSet.has(cmd));
const missingInVerify = [...ciSet].filter((cmd) => !verifySet.has(cmd) && !CI_ONLY.has(cmd));

const only = (label, list) => {
  if (!list.length) return;
  console.error(`[check:verify-parity] ${label} ${list.length} 项：`);
  for (const cmd of list.sort()) console.error("  - " + cmd);
};

if (missingInCi.length || missingInVerify.length) {
  only("verify 有、CI 没跑", missingInCi);
  only("CI 有、verify 没跑", missingInVerify);
  console.error("[check:verify-parity] 请同步 package.json 的 verify 与 .github/workflows/ci.yml");
  process.exit(1);
}

console.log(
  `[check:verify-parity] 通过：verify 与 CI 门禁一致（${verifySet.size} 项，CI 额外准备步骤 ${CI_ONLY.size} 个）`
);
