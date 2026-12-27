/**
 * ztheme-render 0.1.0（M1 alpha）：渲染验收运行器。
 *
 * 职责（方案 §5.2 / §5.3）：Playwright 采集真实页面「事实」，POST 给站点
 * `/r/render-check` 做唯一判定；本文件不实现对比度/阈值公式。
 *
 * 命令：
 *   ztheme-render init [--dir .] [--force] [--base-url http://127.0.0.1:3000]
 *   ztheme-render [run] [--config .ztheme/render.json] [--profile cjk|theme]
 *                      [--base-url URL] [--api-base URL] [--routes /,/settings]
 *                      [--scheme light|dark] [--json] [--markdown] [--report FILE] [--strict]
 *                      [--update-baseline] [--with-audit] [--audit-json FILE] [--audit-strict]
 *                      [--no-screenshot] [--max-nodes N]
 *
 * 退出码（方案 §5.3.3 / Q4）：0 通过（非 strict 下 unknown 只报告）；1 有 fail，或 strict
 * 下有 unknown / truncated；2 配置错误、浏览器/网络失败、站点返回非 2xx 等运行错误。
 * 判定放在服务端：api-base 默认取 ZTHEME_BASE 或 https://www.ztheme.com.cn。
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASELINE_SCHEMA,
  buildBaseline,
  compareWithBaseline,
  engineCompatible,
} from "./baseline.mjs";

export const RENDER_VERSION = "0.1.0";

const DEFAULT_API_BASE = "https://www.ztheme.com.cn";
const DEFAULT_TEMPLATE = {
  version: 1,
  baseUrl: "http://127.0.0.1:3000",
  routes: [{ id: "home", path: "/" }],
  viewports: [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ],
  colorSchemes: ["light", "dark"],
  locale: "zh-CN",
  timezone: "Asia/Shanghai",
  includeSelectors: [],
  excludeSelectors: ["[data-ztheme-ignore]"],
  thresholds: { textContrast: 4.5, largeTextContrast: 3 },
  waitFor: { selector: "body", timeoutMs: 15000 },
  maxNodesPerPage: 300,
  baseline: ".ztheme/render-baseline.json",
  artifactsDir: ".ztheme/artifacts",
};

function parseArgs(argv) {
  const flags = new Set();
  const values = new Map();
  const positionals = [];
  const valueFlags = new Set([
    "dir",
    "config",
    "base-url",
    "api-base",
    "profile",
    "report",
    "routes",
    "scheme",
    "max-nodes",
    "audit-json",
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (valueFlags.has(name)) {
        const value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
        if (value === undefined) throw new UsageError("--" + name + " 缺少取值");
        values.set(name, value);
      } else {
        flags.add(name);
      }
    } else {
      positionals.push(arg);
    }
  }
  return { flags, values, positionals };
}

class UsageError extends Error {}

function printHelp() {
  console.log(`ztheme-render ${RENDER_VERSION} —— Ztheme 渲染验收（alpha）

用法：
  ztheme-render init [--dir .] [--force] [--base-url http://127.0.0.1:3000]
  ztheme-render [run] [--config .ztheme/render.json] [--profile cjk|theme]
                [--base-url URL] [--api-base URL] [--routes /,/settings]
                [--scheme light|dark] [--json] [--markdown] [--report FILE] [--strict]
                [--update-baseline] [--with-audit] [--audit-json FILE] [--audit-strict]
                [--no-screenshot] [--max-nodes N]

基线（M2）：
  --update-baseline   用本次结果写入基线（默认 .ztheme/render-baseline.json），exit 0
  默认运行时若基线存在，自动对比：新增退化 / 已修复 / 持续失败 / 新增未知
源码审计（M2，可选）：
  --with-audit        调用同仓/已配置的 ztheme-cli audit . --json 合并为 sourceAudit
  --audit-json FILE   合并已有 audit JSON（离线/自定义扫描范围）
  --audit-strict      audit warnings > 0 也判失败（默认只有 errors 判失败）

环境变量：
  ZTHEME_BASE   站点 API 地址（判定入口在 <ZTHEME_BASE>/r/render-check）

退出码：0 通过；1 fail 或 strict 下 unknown/truncated；2 配置/运行错误。
需要先安装浏览器：npx playwright install chromium`);
}

function readConfig(configPath) {
  if (!existsSync(configPath)) {
    throw new UsageError("找不到配置文件 " + configPath + "（先运行 ztheme-render init）");
  }
  let cfg;
  try {
    cfg = JSON.parse(readFileSync(configPath, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new UsageError("配置文件不是合法 JSON：" + configPath + "：" + String(error.message || error));
  }
  if (!cfg || typeof cfg !== "object") throw new UsageError("配置文件必须是对象");
  if (!Array.isArray(cfg.routes) || cfg.routes.length === 0) {
    throw new UsageError("配置缺少 routes（至少一条 { id, path }）");
  }
  for (const route of cfg.routes) {
    if (!route || typeof route.id !== "string" || typeof route.path !== "string" || !route.path.startsWith("/")) {
      throw new UsageError("routes 项必须是 { id: string, path: \"/...\" }");
    }
  }
  return cfg;
}

function absFromCwd(p) {
  return isAbsolute(p) ? p : resolve(process.cwd(), p);
}

/**
 * 在浏览器页面内执行：只采集事实，不做任何 pass/fail 判定。
 * 该函数会被序列化到页面上下文，必须自包含（不能引用外部变量）。
 */
function collectFactsInPage(opts) {
  const {
    rootSelector,
    includeSelectors,
    excludeSelectors,
    maxNodes,
    tolerancePx,
    routeId,
    routePath,
    state,
    viewport,
    colorScheme,
  } = opts;

  const CJK_FALLBACK_RE =
    /(PingFang|Hiragino|Microsoft YaHei|Noto Sans (?:SC|CJK|TC|HK)|Noto Serif (?:SC|CJK|TC|HK)|Source Han|Songti|SimSun|Heiti|WenQuanYi|Ztheme Han|STHeiti|STSong|SimHei|FangSong|KaiTi)/i;

  function parseRgba(str) {
    if (!str) return null;
    const m = String(str)
      .trim()
      .match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (![m[1], m[2], m[3], a].every((n) => Number.isFinite(Number(n)))) return null;
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a];
  }

  function composite(top, bottom) {
    const a = Math.max(0, Math.min(1, top[3]));
    const r = top.slice(0, 3).map((v, i) => Math.round(v * a + bottom[i] * (1 - a)));
    return [r[0], r[1], r[2], 1];
  }

  function toRgb(c) {
    return "rgb(" + Math.round(c[0]) + ", " + Math.round(c[1]) + ", " + Math.round(c[2]) + ")";
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE", "META", "LINK"]);
  const exclude = (excludeSelectors || []).filter(Boolean).join(",");

  function selectorFor(el) {
    const parts = [];
    let n = el;
    let guard = 0;
    while (n && n.nodeType === 1 && n !== document.documentElement && guard++ < 10) {
      if (n.id) {
        parts.unshift("#" + CSS.escape(n.id));
        break;
      }
      const tag = n.tagName.toLowerCase();
      let idx = 1;
      let sib = n;
      while ((sib = sib.previousElementSibling)) {
        if (sib.tagName === n.tagName) idx++;
      }
      parts.unshift(tag + ":nth-of-type(" + idx + ")");
      if (n === document.body) break;
      n = n.parentElement;
    }
    return parts.join(" > ");
  }

  function backgroundOf(el) {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    let bg = [255, 255, 255, 1];
    for (const node of chain) {
      const cs = window.getComputedStyle(node);
      if (cs.backgroundImage && cs.backgroundImage !== "none") {
        return { background: null, issue: "background-unresolvable:background-image" };
      }
      if (cs.backdropFilter && cs.backdropFilter !== "none") {
        return { background: null, issue: "background-unresolvable:backdrop-filter" };
      }
      if (cs.mixBlendMode && cs.mixBlendMode !== "normal") {
        return { background: null, issue: "background-unresolvable:mix-blend-mode" };
      }
      if (cs.filter && cs.filter !== "none") {
        return { background: null, issue: "background-unresolvable:filter" };
      }
      if (cs.opacity !== "" && parseFloat(cs.opacity) < 1) {
        return { background: null, issue: "background-unresolvable:opacity" };
      }
      const c = parseRgba(cs.backgroundColor);
      if (c && c[3] > 0) bg = composite(c, bg);
    }
    return { background: toRgb(bg), issue: null };
  }

  function overflowOf(el, textRect) {
    const tol = tolerancePx;
    let clipped = false;
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const acs = window.getComputedStyle(a);
      const ox = acs.overflowX;
      const oy = acs.overflowY;
      if (/hidden|clip/.test(ox) || /hidden|clip/.test(oy)) {
        const ar = a.getBoundingClientRect();
        if (
          textRect.right > ar.right + tol ||
          textRect.left < ar.left - tol ||
          textRect.bottom > ar.bottom + tol ||
          textRect.top < ar.top - tol
        ) {
          clipped = true;
          break;
        }
      }
    }
    let horizontal = false;
    const parent = el.parentElement;
    for (const box of [el, parent]) {
      if (box && box.clientWidth > 0 && box.scrollWidth > box.clientWidth + tol) {
        const cs = window.getComputedStyle(box);
        if (/auto|scroll|hidden|clip/.test(cs.overflowX) || box === el) horizontal = true;
      }
    }
    return {
      horizontal,
      clipped,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      tolerancePx: tol,
    };
  }

  if (document.fonts && document.fonts.ready) {
    // 已在外部 await document.fonts.ready；这里不再等待（evaluate 不能依赖未决 Promise），只读状态。
  }
  const fontsLoaded = !document.fonts || document.fonts.status === "loaded";

  const roots = [];
  if (includeSelectors && includeSelectors.length) {
    for (const sel of includeSelectors) {
      document.querySelectorAll(sel).forEach((el) => roots.push(el));
    }
  } else if (rootSelector && document.querySelector(rootSelector)) {
    roots.push(document.querySelector(rootSelector));
  } else if (document.querySelector("main")) {
    roots.push(document.querySelector("main"));
  } else {
    roots.push(document.body);
  }

  const seen = new Set();
  const candidates = [];
  for (const root of roots) {
    if (!root) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement) candidates.push(node);
    }
  }

  const facts = [];
  let total = 0;
  let truncated = false;

  for (const textNode of candidates) {
    if (seen.has(textNode)) continue;
    seen.add(textNode);
    const raw = (textNode.nodeValue || "").replace(/\s+/g, " ").trim();
    if (!raw) continue;
    const el = textNode.parentElement;
    if (!el || SKIP_TAGS.has(el.tagName)) continue;
    if (el.closest("[aria-hidden='true']")) continue;
    if (exclude && el.closest(exclude)) continue;

    const range = document.createRange();
    range.selectNodeContents(textNode);
    const rect = range.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const cs = window.getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;

    total += 1;
    if (facts.length >= maxNodes) {
      truncated = true;
      continue;
    }

    const bg = backgroundOf(el);
    let foreground = cs.color;
    const fg = parseRgba(foreground);
    if (fg && bg.background) {
      const bgRgb = bg.background.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
      if (bgRgb && fg[3] < 1) {
        foreground = toRgb(composite(fg, [Number(bgRgb[1]), Number(bgRgb[2]), Number(bgRgb[3]), 1]));
      }
    }

    facts.push({
      routeId,
      path: routePath,
      state,
      viewport,
      colorScheme,
      locator: {
        selector: selectorFor(el),
        textSample: raw.slice(0, 500),
        bbox: {
          x: Math.round(rect.x * 100) / 100,
          y: Math.round(rect.y * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
        },
      },
      fontSizePx: parseFloat(cs.fontSize) || 16,
      fontWeight: parseInt(cs.fontWeight, 10) || 400,
      foreground,
      background: bg.background,
      ...(bg.issue ? { backgroundIssue: bg.issue } : {}),
      fontFamily: cs.fontFamily,
      fontLoaded: fontsLoaded,
      cjkFallback: CJK_FALLBACK_RE.test(cs.fontFamily || ""),
      overflow: overflowOf(el, rect),
      evidence: { textLength: raw.length },
    });
  }

  return { facts, total, truncated };
}

function summarizeAudit(raw) {
  const findings = Array.isArray(raw?.findings) ? raw.findings : [];
  const byRule = {};
  for (const f of findings) {
    const rule = String((f && f.rule) || "unknown");
    byRule[rule] = (byRule[rule] || 0) + 1;
  }
  return {
    schemaVersion: raw?.schemaVersion ?? null,
    toolVersion: raw?.toolVersion ?? null,
    summary: {
      files: raw?.summary?.files ?? null,
      errors: Number(raw?.summary?.errors || 0),
      warnings: Number(raw?.summary?.warnings || 0),
      findings: findings.length,
      byRule,
    },
    sample: findings.slice(0, 30).map((f) => ({
      file: f.file,
      line: f.line,
      column: f.column,
      rule: f.rule,
      severity: f.severity,
      value: f.value,
    })),
  };
}

function findAuditCli() {
  if (process.env.ZTHEME_CLI_BIN && existsSync(process.env.ZTHEME_CLI_BIN)) {
    return process.env.ZTHEME_CLI_BIN;
  }
  try {
    const candidate = fileURLToPath(new URL("../../cli/ztheme.mjs", import.meta.url));
    if (existsSync(candidate)) return candidate;
  } catch {
    /* ignore */
  }
  return null;
}

function loadSourceAudit(values, flags) {
  const auditJsonPath = values.get("audit-json");
  if (auditJsonPath) {
    try {
      return summarizeAudit(JSON.parse(readFileSync(absFromCwd(auditJsonPath), "utf8").replace(/^\uFEFF/, "")));
    } catch (error) {
      return { error: "读取 --audit-json 失败：" + String((error && error.message) || error) };
    }
  }
  if (!flags.has("with-audit")) return null;
  const cli = findAuditCli();
  if (!cli) return { error: "找不到 ztheme-cli（可用 ZTHEME_CLI_BIN 指定 cli/ztheme.mjs）" };
  const out = spawnSync(process.execPath, [cli, "audit", process.cwd(), "--json"], {
    cwd: process.cwd(),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (out.status !== 0) {
    return { error: "ztheme audit 退出 " + out.status + "：" + String(out.stderr || out.stdout || "").slice(0, 300) };
  }
  try {
    return summarizeAudit(JSON.parse(out.stdout));
  } catch (error) {
    return { error: "ztheme audit 输出不是合法 JSON：" + String((error && error.message) || error) };
  }
}

function buildMarkdownSummary(report) {
  const lines = [];
  lines.push("## Ztheme 渲染验收（" + report.engine.name + " " + report.engine.version + "）");
  lines.push("");
  const t = report.target;
  lines.push("- profile：`" + t.profile + "` · " + t.baseUrl + " · " + t.colorSchemes.join("/"));
  lines.push(
    "- 结果：**" +
      (report.ok === true ? "通过" : report.ok === false ? "失败" : "未验证（含 unknown）") +
      "** — pass " + report.summary.pass + " / fail " + report.summary.fail + " / unknown " + report.summary.unknown + "（total " + report.summary.total + "）"
  );
  if (report.baseline?.updated) {
    lines.push("- 基线：**已更新**（fail " + report.baseline.counts.fail + " / unknown " + report.baseline.counts.unknown + "）");
  } else if (report.baseline?.present) {
    lines.push(
      "- 相对基线：**新增退化 " + report.baseline.newRegressions + "** · 已修复 " + report.baseline.fixed +
        " · 持续失败 " + report.baseline.persisting + " · 新增无法判定 " + report.baseline.newUnknown
    );
  } else {
    lines.push("- 基线：未建立（`--update-baseline` 建立）");
  }
  lines.push(
    "- 覆盖：页面 " + report.coverage.pages.length + "，截断页面 " + report.summary.truncatedPages +
      "，错误页面 " + report.summary.errorPages + "；字形覆盖 `" + report.coverage.glyphs + "`"
  );
  if (report.sourceAudit) {
    if (report.sourceAudit.error) lines.push("- 源码审计：失败 — " + report.sourceAudit.error);
    else {
      lines.push(
        "- 源码审计：warnings " + report.sourceAudit.summary.warnings + " / errors " + report.sourceAudit.summary.errors +
          " / findings " + report.sourceAudit.summary.findings + "（" + JSON.stringify(report.sourceAudit.summary.byRule) + "）"
      );
    }
  }
  const nonPass = report.findings.filter((f) => f.status !== "pass");
  if (nonPass.length > 0) {
    lines.push("", "| 状态 | 规则 | 路由 | 视口/配色 | 证据 |", "|---|---|---|---|---|");
    for (const f of nonPass.slice(0, 20)) {
      const detail = f.reason || (f.measured && f.measured.contrast !== undefined ? "对比度 " + f.measured.contrast + " < " + (f.threshold && f.threshold.min) : "");
      lines.push(
        "| " + f.status + " | `" + f.ruleId + "` | " + f.path + (f.state && f.state !== "default" ? " (" + f.state + ")" : "") +
          " | " + f.viewport + "/" + f.colorScheme + " | " + String(detail).replace(/\|/g, "\\|") + " |"
      );
    }
    if (nonPass.length > 20) lines.push("", "…其余 " + (nonPass.length - 20) + " 条见报告");
  }
  lines.push("", "复算：`" + report.reproduce + "`");
  return lines.join("\n");
}

async function commandInit(values, flags) {
  const dir = values.get("dir") || ".";
  const target = join(resolve(process.cwd(), dir), ".ztheme", "render.json");
  if (existsSync(target) && !flags.has("force")) {
    console.log("已存在 " + target + "（如需覆盖加 --force）");
    return;
  }
  const template = structuredClone(DEFAULT_TEMPLATE);
  if (values.get("base-url")) template.baseUrl = values.get("base-url");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(template, null, 2) + "\n", "utf8");
  console.log("已写入 " + target);
  console.log("下一步：启动你的应用（token 文件里声明的端口/地址），然后运行：");
  console.log("  ztheme-render --config " + target + " --profile cjk");
}

async function commandRun(values, flags) {
  const configPath = absFromCwd(values.get("config") || ".ztheme/render.json");
  const cfg = readConfig(configPath);
  const profile = values.get("profile") || "theme";
  if (profile !== "cjk" && profile !== "theme") throw new UsageError("--profile 只能是 cjk 或 theme");
  const baseUrl = (values.get("base-url") || cfg.baseUrl || "").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(baseUrl)) throw new UsageError("缺少合法的 baseUrl（config.baseUrl 或 --base-url）");
  const apiBase = (values.get("api-base") || process.env.ZTHEME_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
  const reportPath = absFromCwd(values.get("report") || ".ztheme/render-report.json");
  const viewports = Array.isArray(cfg.viewports) && cfg.viewports.length > 0
    ? cfg.viewports
    : [{ name: "desktop", width: 1440, height: 900 }];
  const allowedSchemes = ["light", "dark"];
  let colorSchemes = Array.isArray(cfg.colorSchemes) && cfg.colorSchemes.length > 0
    ? cfg.colorSchemes.filter((s) => allowedSchemes.includes(s))
    : ["light"];
  const schemeOverride = values.get("scheme");
  if (schemeOverride) colorSchemes = [schemeOverride];
  if (colorSchemes.length === 0) throw new UsageError("colorSchemes 为空或非法（只支持 light / dark）");

  let routes = cfg.routes;
  const routeOverride = values.get("routes");
  if (routeOverride) {
    routes = routeOverride
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((path) => ({ id: path === "/" ? "home" : path.replace(/^\/+/, "").replace(/[^a-z0-9-]+/gi, "-").toLowerCase(), path }));
  }
  if (routes.length === 0) throw new UsageError("routes 为空");

  const maxNodes = Number(values.get("max-nodes")) > 0
    ? Math.floor(Number(values.get("max-nodes")))
    : Number(cfg.maxNodesPerPage) > 0
      ? Math.floor(Number(cfg.maxNodesPerPage))
      : 300;
  const threshold = Number(cfg.thresholds?.textContrast);
  const largeThreshold = Number(cfg.thresholds?.largeTextContrast);
  const timeoutMs = Number(cfg.waitFor?.timeoutMs) > 0 ? Number(cfg.waitFor.timeoutMs) : 15000;
  const tolerancePx = Number(cfg.thresholds?.overflowTolerancePx) >= 0 ? Number(cfg.thresholds.overflowTolerancePx) : 1;

  // M2：基线文件路径、引擎兼容性（major.minor 一致才允许对比）、配置摘要。
  const baselineRel = cfg.baseline || ".ztheme/render-baseline.json";
  const baselinePath = absFromCwd(baselineRel);
  const updateBaseline = flags.has("update-baseline");
  const configDigest = createHash("sha256").update(JSON.stringify(cfg)).digest("hex");
  let existingBaseline = null;
  if (!updateBaseline && existsSync(baselinePath)) {
    try {
      existingBaseline = JSON.parse(readFileSync(baselinePath, "utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      throw new Error("基线文件不是合法 JSON：" + baselinePath + "：" + String((error && error.message) || error));
    }
    if (!existingBaseline || existingBaseline.schema !== BASELINE_SCHEMA) {
      throw new Error("基线文件 schema 不支持：" + String(existingBaseline && existingBaseline.schema) + "（需要 " + BASELINE_SCHEMA + "，请重新 --update-baseline）");
    }
    if (!engineCompatible(existingBaseline.engine?.version, RENDER_VERSION)) {
      throw new Error(
        "基线引擎版本不兼容（基线 " + String(existingBaseline.engine?.version || "未知") + " vs 当前 " + RENDER_VERSION +
          "）；确认后请重新运行 --update-baseline"
      );
    }
  }

  const { chromium } = await import("playwright");
  const runId = new Date().toISOString().replace(/[:.]/g, "-") + "-" + Math.random().toString(16).slice(2, 8);
  const artifactsDir = cfg.artifactsDir ? absFromCwd(cfg.artifactsDir) : null;
  const runArtifactsDir = artifactsDir ? join(artifactsDir, runId) : null;
  const takeScreenshots = Boolean(runArtifactsDir) && !flags.has("no-screenshot");

  const browser = await chromium.launch({ headless: true });
  const facts = [];
  const coveragePages = [];
  const pageArtifacts = new Map();
  const ranSchemes = new Set();
  try {
    for (const route of routes) {
      const states = Array.isArray(route.states) && route.states.length > 0 ? route.states : ["default"];
      for (const state of states) {
        for (const vp of viewports) {
          for (const scheme of colorSchemes) {
            const context = await browser.newContext({
              viewport: { width: Number(vp.width) || 1440, height: Number(vp.height) || 900 },
              deviceScaleFactor: 1,
              locale: cfg.locale || "zh-CN",
              timezoneId: cfg.timezone || "Asia/Shanghai",
              colorScheme: scheme,
              reducedMotion: "reduce",
            });
            const page = await context.newPage();
            const url = baseUrl + route.path + (state !== "default" ? (route.path.includes("?") ? "&" : "?") + "state=" + encodeURIComponent(state) : "");
            try {
              await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
              if (cfg.waitFor?.selector) {
                await page.waitForSelector(cfg.waitFor.selector, { timeout: timeoutMs });
              }
              await page.evaluate(async () => {
                if (document.fonts && document.fonts.ready) await document.fonts.ready;
              });
              await page.addStyleTag({
                content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
              });
              const collected = await page.evaluate(collectFactsInPage, {
                rootSelector: cfg.rootSelector || null,
                includeSelectors: Array.isArray(cfg.includeSelectors) ? cfg.includeSelectors : [],
                excludeSelectors: Array.isArray(cfg.excludeSelectors) ? cfg.excludeSelectors : [],
                maxNodes,
                tolerancePx,
                routeId: route.id,
                routePath: route.path,
                state,
                viewport: vp.name || `${vp.width}x${vp.height}`,
                colorScheme: scheme,
              });
              facts.push(...collected.facts);
              ranSchemes.add(scheme);
              const pageKey = `${route.id}:${vp.name || vp.width + "x" + vp.height}:${scheme}`;
              let screenshot = null;
              if (takeScreenshots) {
                screenshot = join("artifacts", runId, `${route.id}-${vp.name || vp.width + "x" + vp.height}-${scheme}.png`);
                try {
                  await page.screenshot({ path: join(artifactsDir, runId, `${route.id}-${vp.name || vp.width + "x" + vp.height}-${scheme}.png`), fullPage: false });
                } catch {
                  screenshot = null;
                }
              }
              if (screenshot) pageArtifacts.set(pageKey, screenshot);
              coveragePages.push({
                routeId: route.id,
                path: route.path,
                state,
                viewport: vp.name || `${vp.width}x${vp.height}`,
                colorScheme: scheme,
                status: "ok",
                totalTextNodes: collected.total,
                collectedFacts: collected.facts.length,
                truncated: collected.truncated,
              });
            } catch (error) {
              coveragePages.push({
                routeId: route.id,
                path: route.path,
                state,
                viewport: vp.name || `${vp.width}x${vp.height}`,
                colorScheme: scheme,
                status: "error",
                error: String((error && error.message) || error).slice(0, 400),
              });
            } finally {
              await context.close();
            }
          }
        }
      }
    }
  } finally {
    await browser.close();
  }

  const failedPages = coveragePages.filter((p) => p.status === "error");
  if (facts.length === 0) {
    const reason = failedPages.length > 0
      ? "所有页面采集失败（例如：" + failedPages[0].error + "）"
      : "页面没有可采集的可见文本节点";
    if (failedPages.length > 0) throw new Error(reason);
    // 页面可达但没有文本节点：交给服务端按“空事实”判定（通常 ok=true 但覆盖率应被看见）
  }

  const res = await fetch(apiBase + "/r/render-check", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "ztheme-render/" + RENDER_VERSION },
    body: JSON.stringify({
      schema: "ztheme.render-facts/1",
      profile,
      facts,
      colorSchemesRan: Array.from(ranSchemes),
      thresholds: {
        ...(Number.isFinite(threshold) ? { textContrast: threshold } : {}),
        ...(Number.isFinite(largeThreshold) ? { largeTextContrast: largeThreshold } : {}),
      },
    }),
  }).catch((error) => {
    throw new Error("无法连接判定站点 " + apiBase + "：" + String((error && error.message) || error));
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error("判定站点返回 " + res.status + "：/r/render-check " + text.slice(0, 300));
  }
  const evaluation = await res.json();
  if (!evaluation || !Array.isArray(evaluation.findings)) {
    throw new Error("站点 /r/render-check 响应格式不符合预期（是否站点版本过旧？）");
  }

  const findings = evaluation.findings.map((f) => {
    if (f.status !== "fail") return f;
    const pageKey = `${f.routeId}:${f.viewport}:${f.colorScheme}`;
    const screenshot = pageArtifacts.get(pageKey);
    return screenshot ? { ...f, evidence: { ...(f.evidence || {}), screenshot } } : f;
  });
  const truncatedAny = coveragePages.some((p) => p.truncated === true);
  const sourceAudit = loadSourceAudit(values, flags);
  const report = {
    schema: "ztheme.render-report/1",
    runId,
    generatedAt: new Date().toISOString(),
    engine: {
      name: "ztheme-render",
      version: RENDER_VERSION,
      contract: "ztheme.render-contract/1",
      ruleset: evaluation.engine?.ruleset ?? evaluation.ruleset ?? null,
      thresholds: evaluation.engine?.thresholds ?? evaluation.thresholds ?? null,
    },
    target: {
      baseUrl,
      profile,
      locale: cfg.locale || "zh-CN",
      timezone: cfg.timezone || "Asia/Shanghai",
      viewports,
      colorSchemes,
    },
    ok: evaluation.ok,
    summary: { ...evaluation.summary, truncatedPages: coveragePages.filter((p) => p.truncated).length, errorPages: failedPages.length },
    coverage: { glyphs: "unchecked", truncated: truncatedAny, pages: coveragePages },
    ...(evaluation.modeCoverage ? { modeCoverage: evaluation.modeCoverage } : {}),
    ...(sourceAudit ? { sourceAudit } : {}),
    findings,
    reproduce: "npx ztheme-render@" + RENDER_VERSION + " --config " + (values.get("config") || ".ztheme/render.json") + " --profile " + profile,
  };

  // M2：基线更新 / 对比（只存签名与状态，不存像素金图与度量数值）。
  let baselineInfo = { present: false, path: baselineRel };
  if (updateBaseline) {
    const baseline = buildBaseline(report, { configDigest });
    mkdirSync(dirname(baselinePath), { recursive: true });
    writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + "\n", "utf8");
    baselineInfo = {
      present: true,
      updated: true,
      path: baselineRel,
      updatedAt: baseline.createdAt,
      digest: "sha256:" + createHash("sha256").update(JSON.stringify(baseline)).digest("hex"),
      counts: { pass: report.summary.pass ?? 0, fail: report.summary.fail ?? 0, unknown: report.summary.unknown ?? 0 },
    };
  } else if (existingBaseline) {
    const diff = compareWithBaseline(report, existingBaseline);
    baselineInfo = {
      present: true,
      path: baselineRel,
      updatedAt: existingBaseline.createdAt ?? null,
      compatible: true,
      configChanged: existingBaseline.configDigest ? existingBaseline.configDigest !== configDigest : null,
      ...diff.counts,
      regressionSignatures: diff.regressions,
      fixedSignatures: diff.fixed,
      newUnknownSignatures: diff.newUnknown,
    };
    report.summary = {
      ...report.summary,
      newRegressions: diff.counts.newRegressions,
      fixed: diff.counts.fixed,
      persisting: diff.counts.persisting,
      newUnknown: diff.counts.newUnknown,
      newFindings: diff.counts.newFindings,
      resolved: diff.counts.resolved,
    };
  }
  report.baseline = baselineInfo;
  const markdown = buildMarkdownSummary(report);

  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  const strict = flags.has("strict");
  const hasFail = findings.some((f) => f.status === "fail");
  const hasUnknown = findings.some((f) => f.status === "unknown");
  const auditErrors = Number(sourceAudit?.summary?.errors || 0);
  const auditWarnings = Number(sourceAudit?.summary?.warnings || 0);
  let exitCode = 0;
  if (updateBaseline) exitCode = failedPages.length > 0 ? 2 : 0;
  else if (failedPages.length > 0 && facts.length === 0) exitCode = 2;
  else if (hasFail) exitCode = 1;
  else if (auditErrors > 0) exitCode = 1;
  else if (flags.has("audit-strict") && auditWarnings > 0) exitCode = 1;
  else if (strict && (hasUnknown || truncatedAny || failedPages.length > 0)) exitCode = 1;
  else if (failedPages.length > 0) exitCode = 2;

  if (flags.has("json")) {
    console.log(JSON.stringify(report, null, 2));
  } else if (flags.has("markdown")) {
    console.log(markdown);
  } else {
    console.log("== Ztheme 渲染验收（" + RENDER_VERSION + "）profile=" + profile + " · " + routes.length + " 路由 × " + viewports.length + " 视口 × " + colorSchemes.length + " 配色");
    const pages = coveragePages.length;
    console.log("   页面：" + pages + "（错误 " + failedPages.length + "）；文本节点 " + coveragePages.reduce((n, p) => n + (p.totalTextNodes || 0), 0) + "；采集事实 " + facts.length + "；截断页面 " + report.summary.truncatedPages);
    console.log("   结果：pass " + (evaluation.summary.pass ?? 0) + " / fail " + (evaluation.summary.fail ?? 0) + " / unknown " + (evaluation.summary.unknown ?? 0));
    console.log("   字形覆盖：unchecked（v1 不做阻塞门，Q3 已拍板）");
    if (baselineInfo.updated) {
      console.log("   基线：已更新 " + baselineInfo.path + "（pass " + baselineInfo.counts.pass + " / fail " + baselineInfo.counts.fail + " / unknown " + baselineInfo.counts.unknown + "）");
    } else if (baselineInfo.present) {
      console.log("   基线：对比 " + baselineInfo.path + " → 新增退化 " + baselineInfo.newRegressions + " / 已修复 " + baselineInfo.fixed + " / 持续失败 " + baselineInfo.persisting + " / 新增未知 " + baselineInfo.newUnknown);
    } else {
      console.log("   基线：未建立（只报告；--update-baseline 建立）");
    }
    if (sourceAudit) {
      if (sourceAudit.error) console.log("   源码审计：失败 — " + sourceAudit.error);
      else console.log("   源码审计：warnings " + sourceAudit.summary.warnings + " / errors " + sourceAudit.summary.errors + " / findings " + sourceAudit.summary.findings + "（" + JSON.stringify(sourceAudit.summary.byRule) + "）");
    }
    const show = findings.filter((f) => f.status !== "pass").slice(0, 20);
    for (const f of show) {
      const where = f.path + (f.state && f.state !== "default" ? "[" + f.state + "]" : "") + " " + f.viewport + "/" + f.colorScheme;
      const detail = f.reason || (f.measured && f.measured.contrast !== undefined ? "对比度 " + f.measured.contrast + " < " + (f.threshold && f.threshold.min) : "");
      console.log("   " + f.status.toUpperCase() + " [" + f.ruleId + "] " + where + (detail ? " — " + detail : ""));
    }
    const nonPass = findings.filter((f) => f.status !== "pass").length;
    if (nonPass > show.length) console.log("   … 其余 " + (nonPass - show.length) + " 条见报告");
    for (const p of coveragePages.filter((x) => x.truncated)) {
      console.log("   truncated：" + p.path + " " + p.viewport + "/" + p.colorScheme + " 只采集 " + p.collectedFacts + " / " + p.totalTextNodes + " 个文本节点");
    }
    for (const p of failedPages) {
      console.log("   PAGE ERROR：" + p.path + " " + p.viewport + "/" + p.colorScheme + " — " + p.error);
    }
    console.log("   报告：" + reportPath);
    console.log(exitCode === 0 ? "OK（exit 0）" : exitCode === 1 ? "FAILED（exit 1）" : "ERROR（exit 2）");
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, "\n" + markdown + "\n", "utf8");
    } catch (error) {
      console.error("ztheme-render：写入 GITHUB_STEP_SUMMARY 失败：" + String((error && error.message) || error));
    }
  }
  process.exitCode = exitCode;
}

export async function runCli(argv) {
  let parsed;
  try {
    parsed = parseArgs(argv);
    const cmd = parsed.positionals[0] || "run";
    if (parsed.flags.has("help") || cmd === "--help") {
      printHelp();
      return;
    }
    if (cmd === "init") {
      await commandInit(parsed.values, parsed.flags);
      return;
    }
    if (cmd !== "run" && cmd !== "render") {
      throw new UsageError("未知子命令：" + cmd + "（支持 init / run）");
    }
    await commandRun(parsed.values, parsed.flags);
  } catch (error) {
    console.error("ztheme-render：" + String((error && error.message) || error));
    process.exitCode = 2;
  }
}
