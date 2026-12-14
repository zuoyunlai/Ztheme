#!/usr/bin/env node
/**
 * 开源/发布前自检门禁。
 *
 * R-13 的可复跑版本。这个仓库是 jnsahaj/tweakcn 的 fork（Apache-2.0），
 * 一旦公开分发，下面这些就不是「最好有」，而是**硬门槛**：
 *
 *   1. 密钥/私钥不能进仓
 *   2. 敏感文件（.env.local、本地数据库目录）不能被 git 跟踪
 *   3. Apache-2.0 fork 必须保留来源声明、补上 NOTICE 与版权声明
 *   4. 上游赞助入口要说明清楚，不能让人误以为是本仓的收款
 *   5. 不该进仓的大文件（构建产物、本地数据库）不能被跟踪
 *
 * 用法：node scripts/check-publish-readiness.mjs [--strict]
 * 默认 exit 0（只报告）；--strict 时有命中即 exit 1。
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const STRICT = process.argv.includes("--strict");

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".tmp",
  ".pgdata",
  ".pglite",
  "public",
  ".turbo",
]);
const TEXT_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".sh",
  ".sql",
  ".txt",
]);

/**
 * 私钥 / 云密钥 / 令牌的特征。
 *
 * 模式一律用**拼接**构造：扫描器文件本身含这些模式字面量，
 * 直接写会把自己扫成命中（第一版就踩了这个）。
 */
const SECRET_PATTERNS = [
  [new RegExp("sk-" + "[A-Za-z0-9]{20,}"), "OpenAI 风格密钥"],
  [new RegExp("AKIA" + "[0-9A-Z]{16}"), "AWS Access Key"],
  [new RegExp("ghp_" + "[A-Za-z0-9]{36}"), "GitHub token"],
  [new RegExp("-----BEGIN " + "(?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "私钥"],
  [new RegExp("-----BEGIN ALIPAY " + "PRIVATE KEY-----"), "支付宝私钥"],
];

/** 扫描器自身：它的模式字面量不该被当成凭据。 */
const SELF = "scripts/check-publish-readiness.mjs";

/** 超过这个体积的已跟踪文件会显著拖慢克隆，需要人工确认。 */
const LARGE_FILE_BYTES = 5 * 1024 * 1024;

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name) || name.startsWith(".next")) continue;
    const path = join(dir, name);
    let st;
    try {
      st = statSync(path);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(path, out);
    else out.push(path);
  }
}

const files = [];
walk(process.cwd(), files);

const findings = [];

// ---- 1. 密钥扫描 ----
for (const path of files) {
  if (!TEXT_EXT.has(extname(path))) continue;
  const rel = relative(process.cwd(), path).split("\\").join("/");
  // .env.example 与 docs/ 里是**示例**，不是真实凭据
  if (rel.endsWith(".env.example") || rel.startsWith("docs/")) continue;
  if (rel === SELF) continue;

  let src;
  try {
    src = readFileSync(path, "utf8");
  } catch {
    continue;
  }
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(src)) {
      findings.push({ rule: "密钥不得进仓", file: rel, text: label });
    }
  }
}

// ---- 2. 敏感文件是否被跟踪 ----
let tracked = [];
try {
  tracked = execSync("git ls-files", { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
} catch {
  findings.push({ rule: "无法读取 git 索引", file: "-", text: "git ls-files 失败" });
}

for (const path of tracked) {
  if (
    path === ".env.local" ||
    path.endsWith("/.env.local") ||
    path.startsWith(".pglite/") ||
    path.startsWith(".pgdata/")
  ) {
    findings.push({ rule: "敏感文件不得被 git 跟踪", file: path, text: "含本地凭据或本地数据" });
  }
}

// ---- 3. Apache-2.0 fork 合规 ----
if (!existsSync("LICENSE")) {
  findings.push({ rule: "缺少 LICENSE", file: "-", text: "Apache-2.0 要求随附许可证" });
} else {
  const license = readFileSync("LICENSE", "utf8");
  if (!license.includes("Apache License")) {
    findings.push({ rule: "LICENSE 不是 Apache-2.0", file: "LICENSE", text: "缺少 Apache License 标识" });
  }
  if (license.includes("[yyyy] [name of copyright owner]")) {
    findings.push({
      rule: "LICENSE 版权声明未填写",
      file: "LICENSE",
      text: "附录里仍是 [yyyy] [name of copyright owner] 占位符",
    });
  }
}

if (!existsSync("NOTICE")) {
  findings.push({
    rule: "缺少 NOTICE",
    file: "-",
    text: "fork 应当说明来源与所作修改（Apache-2.0 §4(d)）",
  });
}

// ---- 3b. 根 Apache-2.0 与 cli/ MIT 的边界 ----
// 两个许可证是刻意分开的：根目录 Apache-2.0，独立发布的 CLI 是 MIT。
// 这里把它变成可校验的约束，避免后续把 Apache 头复制进 cli/ 或误改许可证。
if (!existsSync("cli/LICENSE")) {
  findings.push({
    rule: "缺少 cli/LICENSE",
    file: "-",
    text: "cli/ 是独立 MIT 发布物，必须随附自己的许可证",
  });
} else {
  const cliLicense = readFileSync("cli/LICENSE", "utf8");
  if (!cliLicense.includes("MIT License")) {
    findings.push({
      rule: "cli/LICENSE 不是 MIT",
      file: "cli/LICENSE",
      text: "cli/ 独立许可为 MIT，不得与根目录 Apache-2.0 混改",
    });
  }
}

try {
  const rootPkg = JSON.parse(readFileSync("package.json", "utf8"));
  if (rootPkg.license !== "Apache-2.0") {
    findings.push({
      rule: "根 package.json 许可证不是 Apache-2.0",
      file: "package.json",
      text: `当前：${rootPkg.license ?? "未声明"}`,
    });
  }
} catch {
  findings.push({ rule: "无法解析根 package.json", file: "package.json", text: "JSON 解析失败" });
}

try {
  const cliPkg = JSON.parse(readFileSync("cli/package.json", "utf8"));
  if (cliPkg.license !== "MIT") {
    findings.push({
      rule: "cli/package.json 许可证不是 MIT",
      file: "cli/package.json",
      text: `当前：${cliPkg.license ?? "未声明"}`,
    });
  }
} catch {
  findings.push({ rule: "无法解析 cli/package.json", file: "cli/package.json", text: "JSON 解析失败" });
}

if (existsSync("README.md")) {
  const readme = readFileSync("README.md", "utf8");
  if (!/jnsahaj\/tweakcn/.test(readme)) {
    findings.push({
      rule: "README 缺少来源声明",
      file: "README.md",
      text: "fork 必须说明上游来源与许可证",
    });
  }
}

// ---- 4. 赞助入口不能指向他人 ----
//
// 原先的规则是「指向上游作者但没写说明就报红」，后来维护者决定直接删掉那个
// 赞助入口（上游作者与本仓维护者不是同一人，把收款入口留在 fork 里会让人
// 误以为在给本仓赞助）。规则随之收紧成：**存在 FUNDING.yml 就不许指向
// 别人**——不写就别写这个文件。
if (existsSync(".github/FUNDING.yml")) {
  const funding = readFileSync(".github/FUNDING.yml", "utf8");
  const targets = [...funding.matchAll(/^\s*([a-z_]+):\s*\[?([^\]\n]*)\]?/gm)]
    .filter((m) => m[1] !== "github" || m[2].trim().length > 0)
    .filter((m) => !/^\s*#/.test(m[0]));
  for (const [, platform, value] of targets) {
    if (value.trim() && /jnsahaj/i.test(value)) {
      findings.push({
        rule: "赞助入口不得指向他人",
        file: ".github/FUNDING.yml",
        text: `${platform} 指向了上游作者；本仓维护者与上游不是同一人，不要在 fork 里留别人的收款入口`,
      });
    }
  }
}

// ---- 5. 环境变量清单完整性 ----
//
// 上线前最容易漏的一步：代码里 `process.env.XXX` 用了一个变量，
// 而 .env.example 从来没写过它。部署方照着 example 配，运行到那条
// 路径才炸，而且往往炸在很晚的地方（OAuth 回调、支付通知）。
//
// 这里只做**单向**检查：代码里读的变量必须在 example 里有条目。
// 反过来不检查——example 里列一些「可选但有说明」的变量是正常的。
if (existsSync(".env.example")) {
  const example = readFileSync(".env.example", "utf8");
  const documented = new Set(
    [...example.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1])
  );

  // 只在服务端代码里找；测试文件不算（测试自己会设环境变量）
  const SCAN_DIRS = ["app", "lib", "actions", "db", "utils", "store"];
  const ENV_RE = /process\.env\.([A-Z][A-Z0-9_]*)/g;
  const missing = new Map();

  function scanEnv(dir) {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (SKIP_DIRS.has(name)) continue;
      const path = join(dir, name);
      let st;
      try {
        st = statSync(path);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        scanEnv(path);
        continue;
      }
      if (!/\.(tsx?|jsx?)$/.test(name)) continue;
      const src = readFileSync(path, "utf8");
      for (const m of src.matchAll(ENV_RE)) {
        const key = m[1];
        // 只关心「看起来是配置项」的：跳过 NODE_ENV 这类运行时/平台注入的
        if (/^(NODE_ENV|NEXT_RUNTIME|NEXT_PHASE|INIT_CWD|PWD|PORT|HOSTNAME)$/.test(key)) continue;
        if (documented.has(key)) continue;
        if (!missing.has(key)) missing.set(key, []);
        missing.get(key).push(relative(process.cwd(), path).split("\\").join("/"));
      }
    }
  }

  for (const dir of SCAN_DIRS) scanEnv(dir);

  for (const [key, where] of missing) {
    findings.push({
      rule: "环境变量没有在 .env.example 里说明",
      file: where[0],
      text: `${key}（在 ${where.length} 处被读取）——部署方照着 example 配会漏掉它`,
    });
  }
}

// ---- 6. 已跟踪的大文件 ----
for (const path of tracked) {
  let size;
  try {
    size = statSync(path).size;
  } catch {
    continue;
  }
  if (size > LARGE_FILE_BYTES) {
    findings.push({
      rule: "已跟踪的大文件",
      file: path,
      text: `${Math.round(size / 1024 / 1024)} MB，会显著拖慢克隆`,
    });
  }
}

const total = findings.length;

if (total === 0) {
  console.log("[check-publish-readiness] OK：发布前自检全部通过");
} else {
  console.error(`[check-publish-readiness] 发现 ${total} 处发布前问题：`);
  for (const finding of findings) {
    console.error(`  ${finding.file}`);
    console.error(`    · ${finding.rule}：${finding.text}`);
  }
}

if (STRICT && total > 0) process.exit(1);
process.exit(0);
