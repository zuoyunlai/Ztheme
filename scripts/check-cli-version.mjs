#!/usr/bin/env node
/**
 * CLI 版本一致性门禁（只报告，不改写）。
 *
 * CLI 是本仓独立发布的 npm 包，版本号散落在 6 个面：
 *   1. cli/package.json            ← 真源
 *   2. lib/cli-version.ts          ← 站点侧镜像
 *   3. cli/README.md               ← 文档里的命令
 *   4. .github/workflows/ztheme-audit.yml ← CI 片段
 *   5. 产品页面（/cli 落地页、首页工具链卡片）← 用户直接照抄的地方
 *   6. 根 README.md                ← 仓库首页的 CLI 命令与默认连接说明
 *
 * 第 5 面最容易漏：页面上的版本号不会因为 CLI 发版而自动更新，
 * 照抄的人会被钉在旧版本——而旧版本可能正带着已修的缺陷
 * （0.0.12 的 CSS 导出会漏掉 chart、sidebar、shadow 等令牌）。
 *
 * 规则：
 *   - lib/cli-version.ts 必须等于 cli/package.json 的 version
 *   - 根 README、cli README 与 workflow 里出现的 ztheme-cli@x.y.z 必须都等于真源
 *     （根 README 的 CLI 片段曾停在 0.0.16 且把默认站点写成 localhost，2026-12-27 修）
 *   - 产品页面里**不得**出现 ztheme-cli@x.y.z 字面量，必须改用 CLI_VERSION 常量
 *   - 两个产品页面必须真的引用了 CLI_VERSION（防止有人把常量删掉再写回字面量）
 *
 * 用法：node scripts/check-cli-version.mjs [--strict]
 * 默认 exit 0（只报告）；--strict 时有命中即 exit 1。
 */
import { readFileSync } from "node:fs";

const PKG = "cli/package.json";
const MIRROR = "lib/cli-version.ts";
const README = "cli/README.md";
const ROOT_README = "README.md";
const WORKFLOW = ".github/workflows/ztheme-audit.yml";

/** 必须使用 CLI_VERSION 常量、不得硬写版本号的产品页面。 */
const PRODUCT_PAGES = ["app/(zh)/cli/page.tsx", "components/home/toolchain.tsx"];

const VERSION_RE = /ztheme-cli@(\d+\.\d+\.\d+)/g;

/**
 * README 顶部的「当前版本 **x.y.z**」不带 `ztheme-cli@` 前缀，VERSION_RE 抓不到。
 * 那恰恰是最容易忘了跟着 bump 的一处：命令都改了、开头那句还写着旧版本。
 */
const CURRENT_VERSION_RE = /当前版本\s*\*\*(\d+\.\d+\.\d+)\*\*/g;

function read(rel) {
  return readFileSync(rel, "utf8");
}

const pkg = JSON.parse(read(PKG));
const source = pkg.version;

const findings = [];

// 1. 镜像必须等于真源
const mirror = read(MIRROR);
const mirrorMatch = mirror.match(/CLI_VERSION\s*=\s*["']([^"']+)["']/);
if (!mirrorMatch) {
  findings.push(`${MIRROR}：找不到 CLI_VERSION 常量`);
} else if (mirrorMatch[1] !== source) {
  findings.push(
    `${MIRROR}：CLI_VERSION = ${mirrorMatch[1]}，与 ${PKG} 的 ${source} 不一致`
  );
}

// 2. 根 README、cli README 与 workflow 里的版本号
for (const rel of [ROOT_README, README, WORKFLOW]) {
  const text = read(rel);
  text
    .split("\n")
    // 发布/撤包示例故意使用别的版本号，不属于当前固定版本
    .filter((line) => !/npm (?:un)?publish/.test(line))
    .forEach((line) => {
      for (const match of line.matchAll(VERSION_RE)) {
        if (match[1] !== source) {
          findings.push(`${rel}：出现 ztheme-cli@${match[1]}，应为 ${source}`);
        }
      }
      for (const match of line.matchAll(CURRENT_VERSION_RE)) {
        if (match[1] !== source) {
          findings.push(`${rel}：写「当前版本 ${match[1]}」，应为 ${source}`);
        }
      }
    });
}

// 3. 产品页面不得硬写版本号，且必须引用常量
for (const rel of PRODUCT_PAGES) {
  const text = read(rel);
  for (const match of text.matchAll(VERSION_RE)) {
    findings.push(
      `${rel}：硬写了 ztheme-cli@${match[1]}，应改用 CLI_VERSION 常量（真源 ${source}）`
    );
  }
  if (!text.includes("CLI_VERSION")) {
    findings.push(`${rel}：没有引用 CLI_VERSION，版本号会随发版漂移`);
  }
}

console.log(`== CLI 版本一致性：真源 ${PKG} = ${source}`);
if (findings.length === 0) {
  console.log(`   6 个面一致（${PRODUCT_PAGES.length} 个产品页面使用常量）`);
} else {
  for (const f of findings) console.log("   " + f);
}
console.log("命中 " + findings.length + " 处");
if (process.argv.includes("--strict") && findings.length > 0) process.exit(1);
