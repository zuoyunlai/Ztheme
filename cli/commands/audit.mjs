import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { auditProject, formatHuman, formatJson } from "../audit.mjs";
import { applyFixes, diffLines } from "../fix.mjs";
import { validateRules } from "../rules.mjs";
import {
  BASE,
  LOCK_DIR,
  LOCK_FILE,
  argv,
  failWith,
  fetchWithRetry,
  flags,
  parseCssVars,
  tryGetJson,
  unreachableHint,
  valueOf,
} from "../runtime.mjs";

/** audit 的位置参数：跳过 --theme / --max-warnings / --token 的取值 */
const auditTargetOf = () => {
  const rest = argv.slice(1);
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg === "--theme" || arg === "--max-warnings" || arg === "--token") {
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

  // audit 的扫描是本地静态检查，主题只用于 token 建议；
  // 站点不可达时不能把整次扫描判成失败（README 明确承诺）。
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

const explainFindings = async (result) => {
  if (flags.has("json")) failWith("--explain 与 --json 不能同时使用", 2);

  const findings = result.findings.slice(0, 40).map((finding) => ({
    rule: finding.rule.slice(0, 80),
    message: finding.evidence.slice(0, 600),
    file: finding.file.slice(0, 200),
    line: finding.line,
  }));
  if (findings.length === 0) {
    console.log("\n[ztheme] 没有可解释的发现。");
    return;
  }

  const token = (valueOf("token") ?? process.env.ZTHEME_TOKEN ?? "").trim();
  if (!token) {
    failWith("--explain 需要站点令牌：设置 ZTHEME_TOKEN 或传 --token <PAT>。", 2);
  }

  let res;
  try {
    res = await fetchWithRetry(BASE + "/api/audit/explain", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify({ findings }),
    });
  } catch {
    failWith(unreachableHint());
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    let reason;
    if (res.status === 401) {
      reason = "令牌无效或已过期";
    } else if (res.status === 402 || res.status === 429) {
      reason = "额度不足或请求过于频繁";
    } else {
      reason = data?.message;
    }
    failWith("解释请求失败 " + res.status + (reason ? "：" + reason : ""));
  }

  const explanation = data?.result;
  console.log("");
  console.log("AI 解释（建议，不替代判定）");
  if (explanation?.summary) console.log(explanation.summary);
  for (const item of explanation?.items ?? []) {
    console.log("");
    console.log("· " + item.rule + "（置信度 " + item.confidence + "）");
    console.log("  " + item.explanation);
    if (item.suggestion) console.log("  建议：" + item.suggestion);
  }
  if (result.findings.length > findings.length) {
    console.log("");
    console.log("只解释了前 " + findings.length + " 条；其余请先用 --json 查看。");
  }
};

export const auditTheme = async () => {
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

  if (flags.has("explain")) await explainFindings(result);

  if (result.errors.length > 0) {
    process.exitCode = 2;
    return;
  }
  const overBudget = maxWarnings !== null && result.summary.warnings > maxWarnings;
  if (result.summary.errors > 0 || overBudget) process.exitCode = 1;
};
