#!/usr/bin/env node
/**
 * ztheme —— 不依赖 shadcn 的主题 CLI。
 *
 * 只做四件事：读索引、看单套、落到本地 CSS、扫仓库漂移。
 * 前 3 件全部走 HTTP；audit 在本地静态扫描，不复制服务端的判定算法。
 * 不用 shadcn CLI、不用 MCP、不需要登录，只要求 Node 18+（用内置 fetch）。
 *
 *   node cli/ztheme.mjs list
 *   node cli/ztheme.mjs show modern-minimal
 *   node cli/ztheme.mjs add modern-minimal [--out ztheme] [--print]
 *   node cli/ztheme.mjs check modern-minimal [--strict]
 *   node cli/ztheme.mjs audit [path] [--json]
 *
 * 默认站点取 ZTHEME_BASE 环境变量，否则 http://localhost:3001。
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { auditProject, formatHuman, formatJson } from "./audit.mjs";
import { TOKENS, toCss } from "./css.mjs";
import { applyFixes, diffLines } from "./fix.mjs";
import { validateRules } from "./rules.mjs";
import { contrastImpact, diffTokens, localDrift, summarizeChanges } from "./upgrade.mjs";

const BASE = (process.env.ZTHEME_BASE ?? "http://localhost:3001").replace(/\/$/, "");

const argv = process.argv.slice(2);
const cmd = argv[0];
const positionals = argv.slice(1).filter((a) => !a.startsWith("--"));
const flags = new Set(argv.filter((a) => a.startsWith("--")).map((a) => a.replace(/^--/, "")));
const outDir = (() => {
  const i = argv.indexOf("--out");
  return i >= 0 ? argv[i + 1] : "ztheme";
})();

const die = (msg) => {
  console.error("[ztheme] " + msg);
  process.exit(1);
};

// 参数白名单：拼写错误的 flag 不能被静默忽略，否则 CI 里 --strcit 也能退出 0。
const BOOL_FLAGS = new Set([
  "help", "print", "dry-run", "strict", "check", "pr", "write", "force", "fix", "json", "quiet",
]);
// lock/rules 的值可省略（省略时取默认锁文件或位置参数），其余带值参数必须给值。
const VALUE_FLAGS = new Set(["out", "patch", "dir", "file", "theme", "max-warnings"]);
const OPTIONAL_VALUE_FLAGS = new Set(["lock", "rules"]);
const COMMAND_FLAGS = {
  add: ["out", "print", "patch", "dry-run"],
  init: ["dir"],
  check: ["strict", "file", "lock", "rules"],
  upgrade: ["check", "pr", "lock", "strict", "write", "force", "file"],
  audit: ["json", "quiet", "fix", "write", "theme", "max-warnings"],
  list: [],
  show: [],
};

const usageError = (msg) => {
  console.error("[ztheme] " + msg);
  process.exit(2);
};

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (!arg.startsWith("--")) continue;
  const name = arg.slice(2);
  if (name === "help") continue;
  const takesValue = VALUE_FLAGS.has(name);
  if (!takesValue && !BOOL_FLAGS.has(name) && !OPTIONAL_VALUE_FLAGS.has(name)) {
    usageError("未知参数 --" + name);
  }
  const allowed = COMMAND_FLAGS[cmd];
  if (allowed && !allowed.includes(name)) usageError("命令 " + cmd + " 不支持参数 --" + name);
  if (takesValue) {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) usageError("参数 --" + name + " 缺值");
  }
}

/**
 * 网络抖动的有限重试：并行 CI / 本机端口刚就绪时，单次 fetch 失败不应
 * 直接把整次 check 判成失败。只重试网络异常，HTTP 4xx/5xx 原样返回。
 * 5 次尝试覆盖约 2.5 秒，连续失败到第 5 次基本可以判定站点不可达。
 */
const fetchWithRetry = async (url, init, attempts = 5) => {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }
  }
  throw lastError;
};

const getJson = async (path) => {
  const res = await fetchWithRetry(BASE + path);
  if (!res.ok) die("请求失败 " + res.status + "：" + BASE + path);
  return res.json();
};

/**
 * 可选端点：旧站点没有该路由时返回 null，不阻断 init。
 * 场景契约属于增强信息，缺失只跳过对应小节。
 */
const getJsonOptional = async (path) => {
  try {
    const res = await fetchWithRetry(BASE + path);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

/**
 * 对比度契约的唯一真源：站点 /r/themes/<slug>/rules 的 checks 字段
 * （对应 data/preset-checks.json）。CLI 不再自己维护一份阈值。
 */
let checksPromise = null;
const getChecks = async () => {
  if (!checksPromise) {
    checksPromise = (async () => {
      const reg = await getJson("/r/themes/registry.json");
      const slug = (reg.items ?? [])[0]?.name;
      if (!slug) die("registry 为空，拿不到检查契约");
      const res = await getJson("/r/themes/" + slug + "/rules");
      const checks = res.checks;
      if (!checks?.pairs?.length) die("规则接口未返回 checks 契约（站点版本过旧？）");
      return checks;
    })();
  }
  return checksPromise;
};

/**
 * 从一份 CSS 里抠出 :root 与 .dark 的变量。
 *
 * 旧实现用正则要求每个声明以分号结尾，于是 globals.css 里最后一行的变量会被静默丢掉
 * （实测：缺分号时不报错、也不提示，只是少验一对）。现在按 ";" 切分再逐段匹配，
 * 最后一段没有分号同样认得。
 */
const parseCssVars = (text) => {
  const blockOf = (selector) => {
    const at = text.indexOf(selector);
    if (at < 0) return {};
    const open = text.indexOf("{", at);
    const close = text.indexOf("}", open);
    if (open < 0 || close < 0) return {};
    const vars = {};
    for (const decl of text.slice(open + 1, close).split(";")) {
      const m = decl.match(/^\s*--([a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
      if (m) vars[m[1]] = m[2].replace(/\s+/g, " ").trim();
    }
    return vars;
  };
  return { light: blockOf(":root"), dark: blockOf(".dark") };
};

/** 把 --file 的参数展开成文件列表：目录则递归收 .css。 */
const expandCssTargets = (input) => {
  const out = [];
  const walk = (p) => {
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const name of readdirSync(p)) {
        if (name === "node_modules" || name === ".next" || name === ".git") continue;
        walk(join(p, name));
      }
      return;
    }
    if (/\.css$/i.test(p)) out.push(p);
  };
  walk(input);
  return out;
};

/**
 * 判定交给站点：POST /r/check（服务端 utils/contrast-check.ts 的唯一实现）。
 *
 * 为什么不自带：CLI 是纯 .mjs、发布在 npm 上，import 不了本仓 TS；自带一份就必然
 * 与门禁漂移。0.0.2 的实测就是四种颜色写法全部被静默跳过，然后打印「对比度全部达标」——
 * 假绿比不检查更危险。
 *
 * 返回 { fails, warns, unknown }，其中 unknown 不是通过。
 */
const postCheck = async (vars, assertions) => {
  const res = await fetchWithRetry(BASE + "/r/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      light: vars.light,
      dark: vars.dark,
      ...(assertions ? { assertions } : {}),
    }),
  });
  if (res.status === 404) {
    die("站点没有 /r/check 接口（版本过旧？）——请升级站点，或改用 ztheme-cli@0.0.3 之前的 check");
  }
  if (!res.ok) die("判定请求失败 " + res.status + "：" + BASE + "/r/check");
  const body = await res.json();
  if (!Array.isArray(body.fails) || !Array.isArray(body.warns)) die("判定响应格式不对（缺 fails/warns）");
  return {
    fails: body.fails,
    warns: body.warns,
    unknown: Array.isArray(body.unknown) ? body.unknown : [],
    assertionResults: Array.isArray(body.assertionResults) ? body.assertionResults : undefined,
    // 项目侧 CJK：站点只对「声明了的字体令牌」下结论；旧站点没有这个字段
    cjk:
      body.cjk && typeof body.cjk === "object" && Array.isArray(body.cjk.checks)
        ? body.cjk
        : undefined,
  };
};

/** 主题 cssVars 的稳定摘要：锁定文件用它判「站点主题是否变了」。 */
const digestOf = (value) =>
  createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex").slice(0, 16);

const LOCK_DIR = ".ztheme";
const LOCK_FILE = join(LOCK_DIR, "theme-lock.json");

const failWith = (msg, code = 1) => {
  console.error("[ztheme] " + msg);
  process.exit(code);
};

const tryGetJson = async (path) => {
  try {
    const res = await fetchWithRetry(BASE + path);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

/** 支持 --name value 与 --name=value；缺值返回 undefined */
const valueOf = (name) => {
  const prefix = "--" + name + "=";
  const inline = argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = argv.indexOf("--" + name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
};

/** audit 的位置参数：跳过 --theme / --max-warnings 的取值 */
const auditTargetOf = () => {
  const rest = argv.slice(1);
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === "--theme" || arg === "--max-warnings") {
      index += 1;
      continue;
    }
    if (arg.startsWith("--")) continue;
    return arg;
  }
  return ".";
};

const loadAuditConfig = (root) => {
  const file = join(root, LOCK_DIR, "audit.json");
  if (!existsSync(file)) return { config: {}, warnings: [] };

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    failWith("无法解析 " + file + "：" + (error?.message ?? error), 2);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    failWith("audit 配置必须是对象：" + file, 2);
  }

  const warnings = [];
  const allowed = ["theme", "include", "exclude", "severity", "ignore", "maxWarnings"];
  for (const key of Object.keys(parsed)) {
    if (!allowed.includes(key)) warnings.push("未知配置项 " + key + "（已忽略）");
  }
  for (const key of ["include", "exclude"]) {
    if (
      parsed[key] !== undefined &&
      (!Array.isArray(parsed[key]) || parsed[key].some((value) => typeof value !== "string"))
    ) {
      failWith("audit." + key + " 必须是字符串数组", 2);
    }
  }
  if (parsed.theme !== undefined && typeof parsed.theme !== "string") {
    failWith("audit.theme 必须是字符串", 2);
  }
  if (
    parsed.maxWarnings !== undefined &&
    (!Number.isInteger(parsed.maxWarnings) || parsed.maxWarnings < 0)
  ) {
    failWith("audit.maxWarnings 必须是非负整数", 2);
  }
  if (parsed.severity !== undefined) {
    if (!parsed.severity || typeof parsed.severity !== "object" || Array.isArray(parsed.severity)) {
      failWith("audit.severity 必须是对象", 2);
    }
    for (const [rule, level] of Object.entries(parsed.severity)) {
      if (!["off", "warn", "error"].includes(level)) {
        failWith("audit.severity." + rule + " 必须是 off / warn / error", 2);
      }
    }
  }
  if (parsed.ignore !== undefined) {
    if (!Array.isArray(parsed.ignore)) failWith("audit.ignore 必须是数组", 2);
    for (const entry of parsed.ignore) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        failWith("audit.ignore 的每一项必须是对象", 2);
      }
      for (const key of ["rule", "file", "value"]) {
        if (entry[key] !== undefined && typeof entry[key] !== "string") {
          failWith("audit.ignore." + key + " 必须是字符串", 2);
        }
      }
    }
  }

  return { config: parsed, warnings };
};

/**
 * 项目规则：只读阈值（圆角上限、间距基准），级别仍由 audit.json 的 severity 决定。
 * 坏掉的规则文件必须让退出码变成 2——当成「没有规则」继续扫会静默放行。
 */
const loadAuditRules = (root) => {
  const file = join(root, LOCK_DIR, "rules.json");
  if (!existsSync(file)) return null;

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    failWith("无法解析 " + file + "：" + (error?.message ?? error), 2);
  }
  const { policy, warnings, errors } = validateRules(parsed);
  for (const warning of warnings) console.error("[ztheme] 警告：" + warning);
  if (errors.length) failWith("rules.json 无效（" + file + "）：" + errors.join("；"), 2);
  return policy;
};

const readLockFile = (root) => {
  const file = join(root, LOCK_FILE);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    failWith("无法解析锁文件 " + file + "：" + (error?.message ?? error), 2);
  }
};

/**
 * audit 的主题来源：本地 CSS 优先（离线、可复现），否则回站点。
 * 拉取失败不阻断扫描，只关闭建议。
 */
const loadAuditTheme = async (root, slug) => {
  const cssFile = join(root, "ztheme", slug + ".css");
  if (existsSync(cssFile)) {
    const vars = parseCssVars(readFileSync(cssFile, "utf8"));
    if (Object.keys(vars.light).length || Object.keys(vars.dark).length) {
      return { slug, source: "lock", tokens: vars };
    }
  }

  const item = await tryGetJson("/r/themes/" + slug);
  if (item?.cssVars) {
    return {
      slug,
      source: "site",
      tokens: {
        light: item.cssVars.light ?? {},
        dark: item.cssVars.dark ?? {},
      },
    };
  }

  console.error("[ztheme] 无法读取主题 " + slug + "，继续扫描但关闭 token 建议");
  return { slug, source: "none", tokens: undefined };
};

/**
 * 把 findings 上的 fix 区间按文件归组，算出改前/改后与 patch。
 * 只读不写——落盘是调用方在 --write 时做的事。
 */
const buildFixPlan = (root, result) => {
  const byFile = new Map();
  for (const finding of result.findings) {
    if (!finding.fix) continue;
    if (!byFile.has(finding.file)) byFile.set(finding.file, []);
    byFile.get(finding.file).push(finding);
  }

  const files = [];
  const fixes = [];
  const patches = [];
  for (const [file, findings] of byFile) {
    const before = readFileSync(join(root, file), "utf8");
    const after = applyFixes(
      before,
      findings.map((finding) => finding.fix)
    );
    const diff = diffLines(file, before, after);
    files.push({ file, before, after, diff });
    if (diff) patches.push(diff);
    for (const finding of findings) {
      fixes.push({
        file: finding.file,
        line: finding.line,
        column: finding.column,
        rule: finding.rule,
        from: finding.evidence,
        to: finding.fix.text,
        confidence: finding.fix.confidence,
      });
    }
  }

  fixes.sort(
    (left, right) =>
      left.file.localeCompare(right.file) || left.line - right.line || left.column - right.column
  );
  return {
    files,
    fixes,
    diff: patches.join("\n"),
    near: fixes.filter((fix) => fix.confidence === "near"),
  };
};

const formatFixHuman = (result, plan, options) => {
  const manual = result.findings.length - plan.fixes.length;
  const lines = [];

  if (!plan.fixes.length) {
    lines.push("没有可自动修的问题（" + manual + " 条需要人工处理）");
    return lines.join("\n");
  }

  const near = plan.near.length;
  if (options.write) {
    lines.push(
      "已写入 " +
        plan.files.filter((entry) => entry.diff).length +
        " 个文件 · " +
        plan.fixes.length +
        " 处" +
        (near ? "（其中近似 " + near + " 处）" : "")
    );
    lines.push("剩余 " + result.summary.warnings + " 条告警 · " + result.summary.errors + " 条错误");
  } else {
    lines.push(
      "可自动修 " +
        plan.fixes.length +
        " 处" +
        (near ? "（其中近似 " + near + " 处）" : "") +
        "，需人工 " +
        manual +
        " 处"
    );
  }

  if (near) {
    lines.push("");
    lines.push("近似修复（不是同色，换的是最近的 token / 刻度）请先确认：");
    for (const fix of plan.near.slice(0, 10)) {
      lines.push("  " + fix.file + ":" + fix.line + "  " + fix.from + "  →  " + fix.to);
    }
  }

  if (plan.diff) {
    lines.push("");
    lines.push(plan.diff);
  }
  return lines.join("\n");
};


const main = async () => {
  if (!cmd || cmd === "help" || flags.has("help")) {
    console.log(`ztheme CLI（不依赖 shadcn）
用法：
  ztheme list                       列出全部主题
  ztheme show <slug>                打印单套主题的 JSON
  ztheme add <slug> [--out dir] [--print]
                                    生成 <dir>/<slug>.css（默认 ztheme/），--print 直接输出
  ztheme add <slug> --patch globals.css [--dry-run]
                                    把主题写进 globals.css 的标记块（幂等）；
                                    --dry-run 只报告会改什么，不落盘
  ztheme check <slug> [--strict]    检查亮暗成对与对比度；--strict 时有不达标即 exit 1
  ztheme check --file globals.css [--strict]
                                    校验你自己的 globals.css（也接受目录，CI 里当门禁用）;
                                    判定走站点 POST /r/check，无法判定的配色 --strict 也算失败；
                                    声明了字体令牌时一并判 CJK 回退
  ztheme check --file globals.css --rules <slug>
                                    同时校验该主题的规则断言（圆角档位/字距/底色明暗）
  ztheme init <slug> [--dir .]      生成 ztheme/<slug>.css + AGENTS.md 片段 + .ztheme/theme-lock.json
  ztheme check --lock [--file x.css]
                                    与锁文件比对：本地 CSS 变差、或站点主题已更新时报警（--strict 判失败）
  ztheme upgrade --check [--lock x.json] [--strict]
                                    与锁文件比对站点当前主题：列出令牌增删改与对比度影响（--strict 判失败）
  ztheme upgrade --pr [--write] [--force]
                                    按站点当前版本生成本地升级分支（默认 dry-run；不 push、不合入）
  ztheme audit [path] [--json] [--theme <slug>] [--max-warnings <n>] [--quiet]
  ztheme audit [path] --fix [--write]    打印可审阅的 patch；--write 才落盘
                                    扫描 TSX/JSX/TS/JS 里的硬编码颜色与任意值；
                                    --json 只输出 JSON；默认只告警，不阻断
环境变量：
  ZTHEME_BASE            站点地址，默认 ${BASE}
  ZTHEME_THEME           audit 的对照主题（等价 --theme）
  ZTHEME_MAX_WARNINGS    audit 的告警阈值（等价 --max-warnings）`);
    return;
  }

  if (cmd === "list") {
    const reg = await getJson("/r/themes/registry.json");
    const items = reg.items ?? [];
    console.log("共 " + items.length + " 套（" + BASE + "）");
    for (const it of items) console.log("  " + it.name);
    return;
  }

  if (cmd === "show") {
    const slug = positionals[0] ?? die("缺少 slug");
    const item = await getJson("/r/themes/" + slug);
    console.log(JSON.stringify(item, null, 2));
    return;
  }

  if (cmd === "add") {
    const slug = positionals[0] ?? die("缺少 slug");
    const item = await getJson("/r/themes/" + slug);
    const css = toCss(slug, item, BASE);

    // --patch：把主题包进标记块，幂等；--dry-run 只报不写
    const patchIdx = argv.indexOf("--patch");
    if (patchIdx >= 0) {
      const target = argv[patchIdx + 1];
      if (!target) die("--patch 需要一个 globals.css 路径");
      if (!existsSync(target)) die("文件不存在：" + target);
      const begin = "/* ztheme:begin " + slug + " */";
      const end = "/* ztheme:end " + slug + " */";
      const marker = begin + "\n" + css + end + "\n";
      const raw = readFileSync(target, "utf8");
      const bIdx = raw.indexOf(begin);
      const eIdx = raw.indexOf(end);
      let next;
      let action;
      if (bIdx >= 0 && eIdx > bIdx) {
        next = raw.slice(0, bIdx) + marker + raw.slice(eIdx + end.length + 1);
        action = "replace";
      } else {
        const sep = raw.endsWith("\n") ? "\n" : "\n\n";
        next = raw + sep + marker;
        action = "append";
      }
      const delta = next.length - raw.length;
      if (flags.has("dry-run")) {
        console.log("[dry-run] " + target + " → " + action + " 标记块（" + begin + "），字节变化 " + (delta >= 0 ? "+" : "") + delta);
        console.log("[dry-run] 未写入任何文件");
        return;
      }
      writeFileSync(target, next);
      console.log("已" + (action === "append" ? "追加到" : "替换进") + " " + target + "（标记块 " + slug + "）");
      return;
    }

    if (flags.has("print")) {
      console.log(css);
      return;
    }
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, slug + ".css");
    writeFileSync(file, css);
    console.log("已写入 " + file);
    console.log("在 globals.css 顶层加一行（注意放在 Tailwind 之后，覆盖优先）：");
    console.log("  @import \"./" + file.replace(/\\/g, "/") + "\";");
    return;
  }

  if (cmd === "init") {
    const slug = positionals[0] ?? die("缺少 slug：ztheme init <slug>");
    const dirAt = argv.indexOf("--dir");
    const root = dirAt >= 0 ? argv[dirAt + 1] : ".";

    const [item, rulesRes, checks, scenesRes] = await Promise.all([
      getJson("/r/themes/" + slug),
      getJson("/r/themes/" + slug + "/rules"),
      getChecks(),
      getJsonOptional("/r/scenes"),
    ]);
    const assertions = rulesRes.assertions ?? [];
    if (!assertions.length) die("该主题没有返回 assertions（站点版本过旧？）");

    const outDir = join(root, "ztheme");
    mkdirSync(outDir, { recursive: true });
    const cssFile = join(outDir, slug + ".css");
    // 给用户看/写进 AGENTS.md 的路径一律相对项目根：--dir 常是绝对路径，
    // 而 globals.css 与 AGENTS.md 都在项目根，绝对路径贴进去既不可移植也难看
    const relCss = "ztheme/" + slug + ".css";
    writeFileSync(cssFile, toCss(slug, item, BASE));

    const agentsFile = join(root, "AGENTS.md");
    const begin = "<!-- ztheme:begin -->";
    const end = "<!-- ztheme:end -->";
    const lightVars = item.cssVars?.light ?? {};
    const darkVars = item.cssVars?.dark ?? {};
    const tokenLines = TOKENS.filter((t) => lightVars[t] !== undefined).map(
      (t) => "| --" + t + " | " + String(lightVars[t]) + " | " + String(darkVars[t] ?? "（同亮色）") + " |"
    );
    // 站点版本过旧或被代理时 scenes 可能不是数组：只跳过可选段落，不让 init 崩掉
    const sceneIds = Array.isArray(scenesRes?.scenes)
      ? scenesRes.scenes
          .slice(0, 4)
          .map((scene) => (scene && typeof scene.id === "string" ? scene.id : ""))
          .filter(Boolean)
      : [];
    const block = [
      begin,
      "## 本项目设计系统（Ztheme · " + slug + "）",
      "",
      "主题来源：" + BASE + "/r/themes/" + slug + " ；规则：" + BASE + "/r/themes/" + slug + "/rules",
      "",
      "改配色后的硬性验收（必须跑，别只看截图）：",
      "",
      "    npx ztheme-cli check --file " + relCss + " --rules " + slug + " --strict",
      "",
      "提交前自查（必须跑，别只看截图）：",
      "",
      "    npx ztheme-cli audit --json",
      "",
      "### 可判定断言",
      "",
      ...assertions.map((a) => "- " + a.kind + (a.token ? "（" + a.token + "）" : "") + " 应为 " + a.expect),
      "",
      ...(sceneIds.length
        ? [
            "### 场景契约",
            "",
            "本项目的页面应遵守场景自检（禁止硬编码颜色、必须使用语义 token）：",
            "    " + BASE + "/r/scenes",
            "新增页面时先选一个最接近的场景（" +
              sceneIds.join(" / ") +
              "…），按它的 tokens 清单落色。",
            "",
          ]
        : []),
      "### 建议（不是硬约束，硬约束见上）",
      "",
      ...((rulesRes.rules && rulesRes.rules.advisory) || []).map((f) => "- " + f),
      "",
      "### 令牌",
      "",
      "| 令牌 | light | dark |",
      "|---|---|---|",
      ...tokenLines,
      end,
    ].join("\n");

    const existing = existsSync(agentsFile) ? readFileSync(agentsFile, "utf8") : "";
    let nextAgents;
    const bIdx = existing.indexOf(begin);
    const eIdx = existing.indexOf(end);
    if (bIdx >= 0 && eIdx > bIdx) {
      nextAgents = existing.slice(0, bIdx) + block + existing.slice(eIdx + end.length);
    } else {
      nextAgents = existing ? existing.replace(/\s*$/, "") + "\n\n" + block + "\n" : "# AGENTS\n\n" + block + "\n";
    }
    writeFileSync(agentsFile, nextAgents);

    mkdirSync(join(root, LOCK_DIR), { recursive: true });
    const verdict = await postCheck({ light: lightVars, dark: darkVars }, assertions);
    const lock = {
      slug,
      label: item.cssVars?.theme?.label ?? slug,
      base: BASE,
      lockedAt: new Date().toISOString(),
      themeDigest: digestOf(item.cssVars),
      // 批次 D：锁住令牌快照，upgrade --check 才能逐项 diff；站点返回验证结论时一并记录
      tokens: { light: lightVars, dark: darkVars },
      ...(rulesRes.verified
        ? { verifiedOk: !!rulesRes.verified.ok, verifiedAt: new Date().toISOString() }
        : {}),
      boundary: checks.boundary ?? 2.6,
      pairs: checks.pairs,
      assertions,
      result: {
        fails: verdict.fails,
        warns: verdict.warns,
        unknown: verdict.unknown,
        assertionFails: (verdict.assertionResults ?? []).filter((r) => !r.ok).map((r) => r.about),
      },
    };
    writeFileSync(join(root, LOCK_FILE), JSON.stringify(lock, null, 2) + "\n");

    console.log("已写入 " + cssFile);
    console.log("已写入 " + agentsFile + "（标记块 " + begin + "）");
    console.log("已写入 " + join(root, LOCK_FILE) + "（digest " + lock.themeDigest + "）");
    console.log("");
    console.log("下一步：把主题 import 进 globals.css（放在 Tailwind 之后）：");
    console.log("  @import \"" + relCss + "\";");
    return;
  }

  if (cmd === "upgrade") {
    const doCheck = flags.has("check");
    const doPr = flags.has("pr");
    if (!doCheck && !doPr) failWith("用法：ztheme upgrade --check 或 upgrade --pr [--write]", 2);
    if (doCheck && doPr) failWith("--check 与 --pr 只能选一个", 2);

    const lockPath = valueOf("lock") ?? LOCK_FILE;
    if (!existsSync(lockPath)) {
      failWith("找不到锁文件：" + lockPath + "（先跑 ztheme init <slug>）", 2);
    }

    let lock;
    try {
      lock = JSON.parse(readFileSync(lockPath, "utf8"));
    } catch (error) {
      failWith("无法解析锁文件 " + lockPath + "：" + (error?.message ?? error), 2);
    }
    if (!lock?.slug) failWith("锁文件缺少 slug：" + lockPath, 2);

    const site = await getJson("/r/themes/" + lock.slug);
    const siteVars = site.cssVars ?? {};
    const siteDigest = digestOf(siteVars);

    if (siteDigest === lock.themeDigest) {
      console.log(
        doPr
          ? `无漂移，不需要升级：站点上的 ${lock.slug} 与锁定版本一致（digest ${siteDigest}）`
          : `无漂移：站点上的 ${lock.slug} 与锁定版本一致（digest ${siteDigest}）`
      );
      return;
    }

    console.log(
      `漂移：站点上的 ${lock.slug} 已更新（锁定 ${lock.themeDigest}，当前 ${siteDigest}）`
    );

    let now = null;
    if (!lock.tokens) {
      // 旧锁文件只存 digest，逐项 diff 需要令牌快照；不拿 digest 反推，也不假装能比
      console.log(
        `  锁文件里没有令牌快照（旧格式），无法逐项列出改动；重跑 ztheme init ${lock.slug} 可升级锁格式。`
      );
      if (doPr) {
        failWith("没有令牌快照就无法生成升级分支；先重跑 ztheme init " + lock.slug, 2);
      }
    } else {
      const variables = { light: siteVars.light ?? {}, dark: siteVars.dark ?? {} };
      const changes = diffTokens(lock.tokens, variables);
      const summary = summarizeChanges(changes);
      console.log(
        `  令牌变化：新增 ${summary.added} / 删除 ${summary.removed} / 修改 ${summary.changed}`
      );
      for (const change of changes) {
        console.log(
          `  · ${change.mode} --${change.token}：${change.before ?? "—"} → ${change.after ?? "—"}`
        );
      }

      // 影响必须按「锁定时的断言」重判当前站点，而不是拿新主题自己跟自己比
      now = await postCheck(variables, lock.assertions ?? []);
      const impact = contrastImpact(lock.result ?? {}, now);
      console.log(
        `  对比度影响：新增问题 ${impact.newFails.length}、修复 ${impact.resolvedFails.length}、新增无法判定 ${impact.newUnknown.length}`
      );
      for (const item of impact.newFails) console.log("    × " + item);
      for (const item of impact.resolvedFails) console.log("    ✓ " + item);
      for (const item of impact.newUnknown) console.log("    ? " + item);
    }

    if (doCheck) {
      console.log(`  跟随更新：重跑 ztheme init ${lock.slug}；保持现状：忽略此提示。`);
      if (flags.has("strict")) process.exit(1);
      return;
    }

    // ---- upgrade --pr ----
    const cssFile = valueOf("file") ?? join("ztheme", lock.slug + ".css");
    if (!existsSync(cssFile)) {
      failWith("找不到生成的主题 CSS：" + cssFile + "（先跑 ztheme init " + lock.slug + "）", 2);
    }

    const localVars = parseCssVars(readFileSync(cssFile, "utf8"));
    const drift = localDrift(localVars, lock.tokens);
    if (drift.length && !flags.has("force")) {
      console.log(`本地 CSS 与锁定令牌不一致（${drift.length} 处），可能手改过：`);
      for (const item of drift.slice(0, 10)) {
        console.log(
          `  · ${item.mode} --${item.token}：本地 ${item.local ?? "—"}，锁定 ${item.locked ?? "—"}`
        );
      }
      if (drift.length > 10) console.log(`  · …共 ${drift.length} 处`);
      failWith("拒绝覆盖本地修改；确认要按站点当前版本重写，请加 --force", 2);
    }
    if (drift.length) {
      console.log(`已加 --force：本地修改将被站点当前版本覆盖（${drift.length} 处）`);
    }

    const branch = "ztheme/upgrade-" + lock.slug;
    if (!flags.has("write")) {
      console.log(
        `[dry-run] 将重写 ${cssFile}、更新 ${lockPath}，并创建分支 ${branch}；加 --write 执行。`
      );
      return;
    }

    let status = "";
    try {
      status = execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });
    } catch {
      failWith("当前目录不是 git 仓库：upgrade --pr --write 需要 git", 2);
    }
    if (status.trim()) {
      failWith("工作区不干净：先提交或暂存现有改动，再跑 upgrade --pr --write", 2);
    }

    try {
      execFileSync("git", ["switch", "-c", branch], { encoding: "utf8", stdio: "pipe" });
    } catch {
      failWith("创建分支失败：" + branch + "（可能已存在或工作区受限）", 2);
    }

    const rulesRes = await tryGetJson("/r/themes/" + lock.slug + "/rules");
    const siteVerified = rulesRes?.verified ?? null;
    const nextLock = {
      ...lock,
      tokens: { light: siteVars.light ?? {}, dark: siteVars.dark ?? {} },
      themeDigest: siteDigest,
      lockedAt: new Date().toISOString(),
      result: {
        fails: now.fails,
        warns: now.warns,
        unknown: now.unknown,
        assertionFails: (now.assertionResults ?? []).filter((r) => !r.ok).map((r) => r.about),
      },
      ...(siteVerified
        ? { verifiedOk: !!siteVerified.ok, verifiedAt: new Date().toISOString() }
        : {}),
    };

    writeFileSync(cssFile, toCss(lock.slug, site, BASE));
    writeFileSync(lockPath, JSON.stringify(nextLock, null, 2) + "\n");
    execFileSync("git", ["add", cssFile, lockPath], { encoding: "utf8" });
    execFileSync(
      "git",
      [
        "commit",
        "-m",
        "chore(ztheme): 升级 " +
          lock.slug +
          "（" +
          String(lock.themeDigest).slice(0, 8) +
          " → " +
          siteDigest.slice(0, 8) +
          "）",
      ],
      { encoding: "utf8", stdio: "pipe" }
    );
    console.log(
      `已创建分支 ${branch} 并提交。下一步：git push -u origin ${branch}，然后开 PR 人审。`
    );
    return;
  }

  if (cmd === "check") {
    const strict = flags.has("strict");
    const fileAt = argv.indexOf("--file");
    const isFile = fileAt >= 0;
    const target = isFile ? argv[fileAt + 1] : positionals[0];

    // --lock：本地 CSS 与锁文件 / 站点当前主题比对，报漂移。
    // 无参数时只比对锁文件与站点当前主题，所以这里不要求 target。
    const lockAt = argv.indexOf("--lock");
    if (!target && lockAt < 0) die("缺少参数：ztheme check <slug> 或 ztheme check --file globals.css [或目录]");
    if (lockAt >= 0) {
      const maybe = argv[lockAt + 1];
      const lockPath = maybe && !maybe.startsWith("--") ? maybe : LOCK_FILE;
      if (!existsSync(lockPath)) die("找不到锁文件：" + lockPath + "（先跑 ztheme init <slug>）");
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));
      let drift = 0;

      if (isFile && target) {
        const vars = parseCssVars(readFileSync(target, "utf8"));
        const verdict = await postCheck(vars, lock.assertions);
        const thenFails = new Set(lock.result?.fails ?? []);
        const thenUnknown = new Set(lock.result?.unknown ?? []);
        console.log(
          "锁定结果：建议修 " + thenFails.size + " / 无法判定 " + thenUnknown.size +
            "；当前文件：建议修 " + verdict.fails.length + " / 无法判定 " + verdict.unknown.length
        );

        // 按集合比较而不是条数：修好 A、弄坏 B 时条数不变，但仍然是漂移
        const newFails = verdict.fails.filter((item) => !thenFails.has(item));
        if (newFails.length) {
          console.log("漂移：当前文件新增 " + newFails.length + " 处对比度问题");
          for (const f of newFails) console.log("  × " + f);
          drift += 1;
        }

        // unknown 增加同样不是「无漂移」：无法判定不等于通过
        const newUnknown = verdict.unknown.filter((item) => !thenUnknown.has(item));
        if (newUnknown.length) {
          console.log("漂移：当前文件新增 " + newUnknown.length + " 处无法判定");
          for (const u of newUnknown) console.log("  ? " + u);
          drift += 1;
        }

        // 规则断言回归：锁文件里记录的失败之外又出现新的失败
        const thenAssertionFails = new Set(lock.result?.assertionFails ?? []);
        const newAssertionFails = (verdict.assertionResults ?? []).filter(
          (result) => !result.ok && !thenAssertionFails.has(result.about)
        );
        if (newAssertionFails.length) {
          console.log("漂移：规则断言新增 " + newAssertionFails.length + " 条失败");
          for (const item of newAssertionFails) console.log("  × " + item.about + " —— " + item.detail);
          drift += 1;
        }

        if (verdict.cjk === undefined) {
          console.log("漂移：站点未返回 CJK 判定（站点版本过旧），不能当成通过");
          drift += 1;
        } else if (verdict.cjk.declared && !verdict.cjk.ok) {
          const bad = verdict.cjk.checks.filter((check) => !check.ok);
          console.log("漂移：本地 CSS 的 CJK 回退不满足 " + bad.length + " 条");
          for (const b of bad) console.log("  × " + b.detail);
          drift += 1;
        }
      }

      const site = await getJson("/r/themes/" + lock.slug);
      const siteDigest = digestOf(site.cssVars);
      if (siteDigest !== lock.themeDigest) {
        console.log("漂移：站点上的 " + lock.slug + " 已更新（锁定 " + lock.themeDigest + "，当前 " + siteDigest + "）");
        console.log("  跟随更新：重跑 ztheme init " + lock.slug + "；保持现状：忽略此提示");
        drift += 1;
      }

      if (!drift) console.log("无漂移：主题与锁定版本一致");
      if (strict && drift) process.exit(1);
      return;
    }


    // 契约（阈值与配对）仍从站点读，CLI 不持有第二份
    const checks = await getChecks();
    const boundary = checks.boundary ?? 2.6;

    // --rules [slug]：把这些主题的规则断言一并交给站点判定（批次 D）
    const rulesAt = argv.indexOf("--rules");
    const rulesSlug = rulesAt >= 0 ? (argv[rulesAt + 1] && !argv[rulesAt + 1].startsWith("--") ? argv[rulesAt + 1] : positionals[0]) : null;
    let assertions = null;
    if (rulesAt >= 0) {
      const slugForRules = rulesSlug ?? positionals[0];
      if (!slugForRules) die("--rules 需要一个 slug：ztheme check --file x.css --rules modern-minimal");
      const rulesRes = await getJson("/r/themes/" + slugForRules + "/rules");
      assertions = rulesRes.assertions;
      if (!Array.isArray(assertions) || !assertions.length) die("该主题没有返回 assertions（站点版本过旧？）");
      console.log("规则断言：" + assertions.length + " 条（来自 " + slugForRules + "）");
    }

    // --file 支持目录：一次 CI 跑完整个项目
    let targets;
    if (isFile) {
      if (!existsSync(target)) die("文件不存在：" + target);
      targets = expandCssTargets(target);
      if (!targets.length) die("在 " + target + " 下没找到 .css 文件");
    } else {
      targets = [null]; // null = 用站点上的预设 slug
    }

    let totalFails = 0;
    let totalWarns = 0;
    let totalUnknown = 0;
    let totalCjk = 0;
    let totalSkipped = 0;
    let cjkUnsupported = false;

    for (const file of targets) {
      let vars;
      const label = file ?? target;
      if (file) {
        vars = parseCssVars(readFileSync(file, "utf8"));
        if (!Object.keys(vars.light).length && !Object.keys(vars.dark).length) {
          console.log(label + "：跳过（没有 :root / .dark 的 CSS 变量）");
          totalSkipped += 1;
          continue;
        }
      } else {
        const item = await getJson("/r/themes/" + target);
        vars = { light: item.cssVars?.light ?? {}, dark: item.cssVars?.dark ?? {} };
        const lk = Object.keys(vars.light).sort(), dk = Object.keys(vars.dark).sort();
        const missing = lk.filter((k) => !dk.includes(k));
        console.log(target + "：" + (missing.length ? "dark 缺 " + missing.length + " 个键" : "亮暗键集一致"));
      }

      const { fails, warns, unknown, assertionResults, cjk } = await postCheck(vars, assertions);

      // 每个模式都必须至少出现一组契约配对；否则「一组都没验」会被当成 0 条通过
      const missingPairModes = [];
      for (const mode of ["light", "dark"]) {
        const hasAnyPair = checks.pairs.some(
          ([fg, bg]) => fg in vars[mode] || bg in vars[mode]
        );
        if (!hasAnyPair) {
          console.log(label + "：" + mode + " 没有任何契约配对令牌，无法判定");
          missingPairModes.push(mode);
          totalUnknown += 1;
        }
      }

      console.log(
        label + "：检查 " + checks.pairs.length + " 组配对（边界 " + boundary + "，站点契约）"
      );
      if (fails.length) {
        console.log("建议修 " + fails.length + " 条：");
        for (const f of fails) console.log("  × " + f);
      }
      if (warns.length) {
        console.log("边界 " + warns.length + " 条（多数场景可接受）：");
        for (const w of warns) console.log("  · " + w);
      }
      if (unknown.length) {
        // 无法判定 ≠ 达标：0.0.2 把这些静默跳过后打印「全部达标」，是最危险的那种假绿
        console.log("无法判定 " + unknown.length + " 条（不算达标，请改用可解析的颜色写法）：");
        for (const u of unknown) console.log("  ? " + u);
      }
      if (cjk === undefined && !cjkUnsupported) {
        // 旧站点没有 cjk 字段。说出来，别让「没判」看起来像「通过」。
        cjkUnsupported = true;
        console.log("CJK 判定：站点未返回（站点版本过旧？），本次跳过，不能当成通过");
      }
      if (cjk?.declared) {
        const bad = cjk.checks.filter((check) => !check.ok);
        if (bad.length) {
          console.log(
            "CJK 回退不满足 " + bad.length + " 条（声明了字体令牌就必须带同类中文回退）："
          );
          for (const b of bad) console.log("  × " + b.detail);
          totalCjk += bad.length;
        } else {
          console.log("CJK 回退：" + cjk.checks.length + " 条已就绪");
        }
      }
      if (assertionResults) {
        const bad = assertionResults.filter((r) => !r.ok);
        if (bad.length) {
          console.log("规则断言不满足 " + bad.length + " 条：");
          for (const b of bad) console.log("  × " + b.about + " —— " + b.detail);
        } else {
          console.log("规则断言 " + assertionResults.length + " 条全部满足");
        }
        totalFails += bad.length;
      }
      if (
        !fails.length &&
        !warns.length &&
        !unknown.length &&
        !assertionResults &&
        missingPairModes.length === 0
      ) {
        console.log("对比度全部达标");
      }
      totalFails += fails.length;
      totalWarns += warns.length;
      totalUnknown += unknown.length;
    }

    if (targets.length > 1 || totalSkipped) {
      console.log(
        "合计：" + targets.length + " 个文件，建议修 " + totalFails + " / 边界 " + totalWarns +
          " / 无法判定 " + totalUnknown +
          (totalCjk ? " / CJK 未就绪 " + totalCjk : "") +
          (totalSkipped ? " / 跳过 " + totalSkipped : "")
      );
    }
    // --strict：不达标、无法判定、CJK 未判定、被跳过的文件都算失败（边界档保持只提示）
    if (strict && (totalFails || totalUnknown || totalCjk || totalSkipped || cjkUnsupported)) {
      process.exit(1);
    }
    return;
  }

  if (cmd === "audit") {
    const target = auditTargetOf();
    const root = resolve(target);
    if (!existsSync(root)) failWith("扫描目录不存在：" + root, 2);

    const { config, warnings } = loadAuditConfig(root);
    for (const warning of warnings) console.error("[ztheme] 警告：" + warning);
    const rules = loadAuditRules(root);

    const flagTheme = valueOf("theme");
    const envTheme = process.env.ZTHEME_THEME;
    const configTheme = typeof config.theme === "string" ? config.theme : undefined;
    const lock = readLockFile(root);
    const slug =
      (flagTheme && flagTheme.trim()) ||
      (envTheme && envTheme.trim()) ||
      configTheme ||
      lock?.slug ||
      null;

    const rawMax = valueOf("max-warnings") ?? process.env.ZTHEME_MAX_WARNINGS ?? config.maxWarnings;
    let maxWarnings = null;
    if (rawMax !== undefined && rawMax !== null && String(rawMax).trim() !== "") {
      const parsed = Number(rawMax);
      if (!Number.isInteger(parsed) || parsed < 0) {
        failWith("--max-warnings 需要非负整数", 2);
      }
      maxWarnings = parsed;
    }

    const fixMode = flags.has("fix");
    const writeMode = flags.has("write");
    if (writeMode && !fixMode) failWith("--write 需要和 --fix 一起用", 2);

    const theme = slug ? await loadAuditTheme(root, slug) : null;
    const scanOptions = {
      root,
      include: config.include,
      exclude: config.exclude,
      severity: config.severity,
      ignore: config.ignore,
      rules,
      theme,
    };
    let result = await auditProject(scanOptions);

    if (fixMode) {
      const plan = buildFixPlan(root, result);
      if (writeMode) {
        for (const entry of plan.files) {
          if (!entry.diff) continue;
          const target = resolve(root, entry.file);
          // 写盘前再卡一道：扫描结果若经符号链接或异常路径指向 root 外，绝不写
          if (target !== resolve(root) && !target.startsWith(resolve(root) + sep)) {
            console.error("[ztheme] 跳过越出 root 的写入：" + entry.file);
            continue;
          }
          writeFileSync(target, entry.after, "utf8");
        }
        // 写后重扫：报告的是「现在还剩什么」，不是「刚才修了什么」。
        result = await auditProject(scanOptions);
      }
      if (flags.has("json")) {
        console.log(
          formatJson({ ...result, fixes: plan.fixes, diff: plan.diff, written: writeMode })
        );
      } else {
        console.log(formatFixHuman(result, plan, { write: writeMode }));
      }
    } else if (flags.has("json")) {
      console.log(formatJson(result));
    } else {
      console.log(formatHuman(result, { quiet: flags.has("quiet") }));
    }

    if (result.errors.length > 0) {
      process.exitCode = 2;
      return;
    }
    const overBudget = maxWarnings !== null && result.summary.warnings > maxWarnings;
    if (result.summary.errors > 0 || overBudget) process.exitCode = 1;
    return;
  }

  die("未知命令 " + cmd + "（用 --help 看用法）");
};

main().catch((e) => die(String(e?.message ?? e)));
