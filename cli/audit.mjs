/**
 * ztheme audit —— 在用户仓库里找设计漂移（零依赖）。
 *
 * 只做静态、高置信度的检查：Tailwind 任意值、行内颜色、裸色值（默认关闭）。
 * 不解析动态字符串、不做 AST、不复制对比度算法；对比度仍归 check / POST /r/check。
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { deltaE, parseColor } from "./color.mjs";
import { RULE_RADIUS, classifySize } from "./rules.mjs";

export const TOOL = "ztheme-cli";
export const SCHEMA_VERSION = 1;

const VERSION = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
})();

export const DEFAULT_SEVERITY = {
  "no-arbitrary-color": "warn",
  "no-arbitrary-size": "warn",
  "no-inline-color": "warn",
  "no-hardcoded-color": "off",
  // 这两条只在 .ztheme/rules.json 声明了对应阈值时才会出手；默认级别只影响
  // 声明之后的阻断与否，不会凭空产生命中。
  "no-excessive-radius": "warn",
  "no-off-grid-spacing": "warn",
};

const DEFAULT_INCLUDE = ["app", "components", "src", "pages"];
const DEFAULT_EXCLUDE = [
  "node_modules",
  ".next",
  ".git",
  "dist",
  "build",
  "coverage",
  ".ztheme",
  "ztheme",
  "components/ui",
  "**/icons/**",
  "**/opengraph-image.tsx",
  "**/twitter-image.tsx",
  "**/icon.tsx",
  "**/apple-icon.tsx",
];
const SOURCE_EXT = /\.(tsx|jsx|ts|js)$/i;
const MAX_FILE_SIZE = 1024 * 1024;

/** 与站点 utils/token-kinds.ts 的 COLOR_TOKEN_KEYS 保持一致（由 tests/cli-token-parity.test.ts 锚定）。 */
export const COLOR_TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "chart-1",
  "chart-2",
  "chart-3",
  "chart-4",
  "chart-5",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
];

const COLOR_PATTERN =
  /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)/i;

const R_COLOR_VALUE =
  /\b(?:bg|text|border(?:-[trblxy])?|fill|stroke|from|via|to|ring|outline(?:-[a-z]+)?|divide(?:-[xy])?|decoration|caret|accent)-\[([^\]\n]+)\]/g;
const R_ARBITRARY_SIZE =
  /\b(?:rounded(?:-[a-z]+)?|p[xytrbl]?|m[xytrbl]?|gap(?:-[xy])?|space-[xy]|shadow)-\[([^\]\n]+)\]/g;
const R_STYLE_BLOCK = /style\s*=\s*\{\{([\s\S]*?)\}\}/g;
const R_STYLE_COLOR =
  /(?:^|[,{\s])(color|background|backgroundColor|borderColor|fill|stroke|boxShadow)\s*:\s*(["'`])([^"'`]*)\2/g;
const R_QUOTED = /(["'`])([^"'`]*)\1/g;
const R_IGNORE = /ztheme-ignore(?:-next-line)?\s*([a-z-]+)?/;

const toPosix = (value) => value.split(sep).join("/");

function globToRegExp(pattern) {
  const normalized = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  let source = "";
  for (let index = 0; index < normalized.length; index++) {
    const char = normalized[index];
    if (char === "*") {
      if (normalized[index + 1] === "*") {
        source += ".*";
        index += 1;
        if (normalized[index + 1] === "/") index += 1;
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp("^" + source + "$");
}

function isExcluded(relPath, exclude) {
  for (const pattern of exclude) {
    if (!/[*?]/.test(pattern)) {
      const trimmed = pattern.replace(/\/+$/, "");
      if (!trimmed) continue;
      if (trimmed.includes("/")) {
        if (relPath === trimmed || relPath.startsWith(trimmed + "/")) return true;
      } else if (relPath.split("/").includes(trimmed)) {
        // 单段目录名（node_modules、.git）在任意层级都排除，不只是根目录
        return true;
      }
    } else if (globToRegExp(pattern).test(relPath)) {
      return true;
    }
  }
  return false;
}

function lineStartsOf(text) {
  const starts = [0];
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "\n") starts.push(index + 1);
  }
  return starts;
}

function positionAt(starts, index) {
  let low = 0;
  let high = starts.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (starts[mid] <= index) low = mid + 1;
    else high = mid - 1;
  }
  const lineIndex = Math.max(0, high);
  return { line: lineIndex + 1, column: index - starts[lineIndex] + 1 };
}

function maskRange(chars, start, end) {
  for (let index = start; index < end; index++) {
    if (chars[index] !== "\n" && chars[index] !== "\r") chars[index] = " ";
  }
}

function regexCanStart(text, index) {
  let cursor = index - 1;
  while (cursor >= 0 && /\s/.test(text[cursor])) cursor -= 1;
  if (cursor < 0) return true;
  const previous = text[cursor];
  // JSX 的 </Tag> 不是正则；除箭头外，< / > 也优先按比较/标签处理。
  if (previous === "<") return false;
  if (previous === ">") return text[cursor - 1] === "=";
  if (/[A-Za-z0-9_$]/.test(previous)) {
    let start = cursor;
    while (start > 0 && /[A-Za-z0-9_$]/.test(text[start - 1])) start -= 1;
    return /^(?:return|throw|case|delete|void|typeof|instanceof|in|of|yield|await|new|else|do)$/.test(
      text.slice(start, cursor + 1)
    );
  }
  return "([{=,:;!&|?+-*%^~".includes(previous);
}

/**
 * 零依赖的轻量词法层，只识别注释、字符串、模板和常见正则字面量。
 * code 保留字符串供既有颜色规则使用；structure 把注释与字面量内容留白，
 * 供 class 上下文和括号配对使用。两者都与原文等长，换行也原样保留。
 */
function lexicalMapsOf(text) {
  const code = text.split("");
  const structure = text.split("");
  const literals = [];

  function readQuoted(start) {
    const quote = text[start];
    let index = start + 1;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += text[index + 1] === "\r" && text[index + 2] === "\n" ? 3 : 2;
        continue;
      }
      if (char === quote) {
        literals.push({
          start,
          end: index + 1,
          segments: [{ start: start + 1, end: index }],
        });
        maskRange(structure, start + 1, index);
        return index + 1;
      }
      if (char === "\n" || char === "\r") {
        maskRange(structure, start + 1, index);
        return index;
      }
      index += 1;
    }
    maskRange(structure, start + 1, index);
    return index;
  }

  function readRegex(start) {
    let index = start + 1;
    let inClass = false;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === "\n" || char === "\r") return start + 1;
      if (char === "[") inClass = true;
      else if (char === "]") inClass = false;
      else if (char === "/" && !inClass) {
        const patternEnd = index;
        index += 1;
        while (index < text.length && /[a-z]/i.test(text[index])) index += 1;
        maskRange(structure, start + 1, patternEnd);
        return index;
      }
      index += 1;
    }
    return start + 1;
  }

  function readTemplate(start) {
    const segments = [];
    let segmentStart = start + 1;
    let index = segmentStart;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += text[index + 1] === "\r" && text[index + 2] === "\n" ? 3 : 2;
        continue;
      }
      if (char === "`") {
        segments.push({ start: segmentStart, end: index });
        literals.push({ start, end: index + 1, segments });
        // 模板表达式整体不参与结构匹配；其中的字符串已由 scanCode 单独记录。
        maskRange(structure, start + 1, index);
        return index + 1;
      }
      if (char === "$" && text[index + 1] === "{") {
        segments.push({ start: segmentStart, end: index });
        index = scanCode(index + 2, true);
        segmentStart = index;
        continue;
      }
      index += 1;
    }
    maskRange(structure, start + 1, index);
    return index;
  }

  function scanCode(start, stopAtBrace = false) {
    let index = start;
    let braceDepth = 0;
    while (index < text.length) {
      const char = text[index];
      const next = text[index + 1];
      if (char === "/" && next === "/") {
        let end = index + 2;
        while (end < text.length && text[end] !== "\n" && text[end] !== "\r") end += 1;
        maskRange(code, index, end);
        maskRange(structure, index, end);
        index = end;
        continue;
      }
      if (char === "/" && next === "*") {
        const close = text.indexOf("*/", index + 2);
        const end = close < 0 ? text.length : close + 2;
        maskRange(code, index, end);
        maskRange(structure, index, end);
        index = end;
        continue;
      }
      if (char === '"' || char === "'") {
        index = readQuoted(index);
        continue;
      }
      if (char === "`") {
        index = readTemplate(index);
        continue;
      }
      if (char === "/" && regexCanStart(text, index)) {
        const end = readRegex(index);
        if (end > index + 1) {
          index = end;
          continue;
        }
      }
      if (stopAtBrace && char === "{") {
        braceDepth += 1;
      } else if (stopAtBrace && char === "}") {
        if (braceDepth === 0) return index + 1;
        braceDepth -= 1;
      }
      index += 1;
    }
    return index;
  }

  scanCode(0);
  return { code: code.join(""), structure: structure.join(""), literals };
}

function closingDelimiter(structure, openIndex) {
  const open = structure[openIndex];
  const close = open === "{" ? "}" : ")";
  let depth = 0;
  for (let index = openIndex; index < structure.length; index++) {
    if (structure[index] === open) depth += 1;
    else if (structure[index] === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function isJsxClassAttribute(structure, index) {
  const previous = structure[index - 1];
  if (previous && /[\w$.-]/.test(previous)) return false;
  const open = structure.lastIndexOf("<", index - 1);
  if (open < 0 || structure.lastIndexOf(">", index - 1) > open) return false;
  return /[A-Za-z_$]/.test(structure[open + 1] ?? "");
}

/** 只保留可明确判定为类名的静态字面量片段，动态表达式本身留白。 */
function classTextOf(text, code, structure, literals) {
  const context = new Uint8Array(text.length);
  const literalByStart = new Map(literals.map((literal) => [literal.start, literal]));
  const ranges = [];
  const attributePattern = /\b(?:className|class)\s*=\s*/g;
  const callPattern = /\b(?:cn|clsx|cva)\s*\(/g;

  for (const match of structure.matchAll(attributePattern)) {
    const index = match.index ?? 0;
    if (!isJsxClassAttribute(structure, index)) continue;
    const valueStart = index + match[0].length;
    const char = structure[valueStart];
    if (char === '"' || char === "'" || char === "`") {
      const literal = literalByStart.get(valueStart);
      if (literal) ranges.push({ start: literal.start, end: literal.end });
    } else if (char === "{") {
      const close = closingDelimiter(structure, valueStart);
      if (close >= 0) ranges.push({ start: valueStart + 1, end: close });
    }
  }

  for (const match of structure.matchAll(callPattern)) {
    const index = match.index ?? 0;
    const previous = structure[index - 1];
    if (previous && /[\w$.-]/.test(previous)) continue;
    const prefix = structure.slice(Math.max(0, index - 30), index);
    if (/\b(?:function|new)\s*$/.test(prefix)) continue;
    const open = index + match[0].lastIndexOf("(");
    const close = closingDelimiter(structure, open);
    if (close >= 0) ranges.push({ start: open + 1, end: close });
  }

  for (const range of ranges) context.fill(1, range.start, range.end);
  const classText = text.split("").map((char) => (char === "\n" || char === "\r" ? char : " "));
  for (const literal of literals) {
    if (!context[literal.start] || !context[literal.end - 1]) continue;
    for (const segment of literal.segments) {
      for (let index = segment.start; index < segment.end; index++) classText[index] = code[index];
    }
  }
  return classText.join("");
}

function extractColor(text) {
  const match = COLOR_PATTERN.exec(text);
  return match ? match[0] : null;
}

function isColorValue(value) {
  if (/^(?:white|black)$/i.test(value.trim())) return true;
  return COLOR_PATTERN.test(value);
}

/** 只有「整个值就是颜色」才算颜色；`shadow-[0_2px_4px_#000]` 仍是尺寸类 */
function isPureColorValue(value) {
  const trimmed = value.trim();
  if (/^(?:white|black)$/i.test(trimmed)) return true;
  if (parseColor(trimmed)) return true;
  return (
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed) ||
    /^(?:rgba?|hsla?|oklch)\([^)]*\)$/i.test(trimmed)
  );
}

function isNonScaleValue(value) {
  if (value.includes("var(")) return true;
  if (
    /^(?:inherit|initial|unset|revert|revert-layer|auto|none|full|transparent|currentcolor)$/i.test(
      value.trim()
    )
  ) {
    return true;
  }
  return (
    /^(?:var|calc|clamp|min|max|env|theme)\(/i.test(value.trim()) ||
    /^-?[\d.]+(?:ch|em|ex|cap|ic|lh|rlh)$/i.test(value.trim())
  );
}

function buildPalette(theme) {
  const palette = new Map();
  for (const mode of ["light", "dark"]) {
    const tokens = theme?.tokens?.[mode];
    if (!tokens) continue;
    for (const token of COLOR_TOKENS) {
      if (palette.has(token)) continue;
      const parsed = parseColor(tokens[token]);
      if (parsed) palette.set(token, parsed);
    }
  }
  return palette;
}

function suggestColorMatch(value, palette) {
  if (!palette.size) return null;
  const parsed = parseColor(value) ?? parseColor(extractColor(value) ?? "");
  if (!parsed) return null;
  let best = null;
  for (const [token, candidate] of palette) {
    const distance = deltaE(parsed, candidate);
    if (!best || distance < best.distance) best = { token, distance };
  }
  if (!best || best.distance >= 10) return null;
  return { suggestion: "--" + best.token, distance: best.distance };
}

function suggestColor(value, palette) {
  return suggestColorMatch(value, palette)?.suggestion ?? null;
}

function ignoredLinesOf(lines) {
  const ignored = new Map();
  const mark = (lineNumber, rule) => {
    if (!ignored.has(lineNumber)) ignored.set(lineNumber, { all: false, rules: new Set() });
    const entry = ignored.get(lineNumber);
    if (rule) entry.rules.add(rule);
    else entry.all = true;
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const match = R_IGNORE.exec(line);
    if (!match) continue;
    const rule = match[1] || null;
    if (line.includes("ztheme-ignore-next-line")) mark(index + 2, rule);
    else mark(index + 1, rule);
  }
  return ignored;
}

function isIgnored(ignored, line, rule) {
  const entry = ignored.get(line);
  if (!entry) return false;
  return entry.all || entry.rules.has(rule);
}

/**
 * @param {object} options
 * @param {string} options.root
 * @param {string[]} [options.include]
 * @param {string[]} [options.exclude]
 * @param {{ slug?: string | null, source?: string, tokens?: { light?: Record<string,string>, dark?: Record<string,string> } }} [options.theme]
 * @param {Record<string, string>} [options.severity]
 * @param {{ radius?: { maxRem: number } | null, spacing?: { baseUnit: number } | null } | null} [options.rules]
 * @param {Array<{ rule?: string, file?: string, value?: string }>} [options.ignore]
 * @param {Date} [options.now]
 */
export async function auditProject(options) {
  const root = options.root ?? process.cwd();
  const rootAbs = resolve(root);
  // include 不许越出 root：`../` 会把扫描（以及 --fix --write）带到仓库外。
  const include = (options.include ?? DEFAULT_INCLUDE).filter((entry) => {
    const abs = resolve(rootAbs, entry);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + sep)) return false;
    return existsSync(abs);
  });
  // 只有「没配 include」时才回退整仓；显式配置了却一个都不可用，应当什么都不扫，
  // 否则一个笔误就会让 CI 扫描并修复整个仓库。
  const effectiveInclude = include.length ? include : options.include ? [] : ["."];
  const exclude = [...DEFAULT_EXCLUDE, ...(options.exclude ?? [])];
  const severity = { ...DEFAULT_SEVERITY, ...(options.severity ?? {}) };
  const policy = options.rules ?? null;
  const ignoreConfig = options.ignore ?? [];
  const palette = buildPalette(options.theme);
  const theme = {
    slug: options.theme?.slug ?? null,
    source: options.theme?.source ?? null,
    suggestions: palette.size > 0,
  };

  const findings = [];
  const errors = [];
  const skipped = [];
  const seen = new Set();
  let scannedFiles = 0;
  let summaryIgnored = 0;

  const addFinding = (file, starts, index, rule, value, evidence, suggestion, extra = null) => {
    const level = severity[rule] ?? "off";
    if (level === "off") return;
    const { line, column } = positionAt(starts, index);
    const key = [file, line, column, rule, value].join("\u0000");
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({
      file,
      line,
      column,
      rule,
      severity: level,
      value,
      evidence,
      suggestion: suggestion ?? null,
      policy: extra?.policy ?? null,
      expected: extra?.expected ?? null,
      actual: extra?.actual ?? null,
      // fix 是「可直接落盘的替换」：绝对偏移 + 新文本；confidence 让 --fix 能区分
      // 「可证明等价」（exact / policy）与「近似」（near），后者必须人先看一眼。
      fix: extra?.fix ?? null,
    });
  };

  const scanFile = (absolute, rel) => {
    let text;
    try {
      text = readFileSync(absolute, "utf8");
    } catch (error) {
      errors.push({ file: rel, message: String(error?.message ?? error) });
      return;
    }
    scannedFiles += 1;
    const starts = lineStartsOf(text);
    const lines = text.split(/\r?\n/);
    const ignored = ignoredLinesOf(lines);
    const { code, structure, literals } = lexicalMapsOf(text);
    const classText = classTextOf(text, code, structure, literals);

    const emit = (match, rule, value, suggestion, extra) => {
      const { line } = positionAt(starts, match.index);
      if (isIgnored(ignored, line, rule)) return "ignored";
      const ignoreMatch = ignoreConfig.find(
        (entry) =>
          (!entry.rule || entry.rule === rule) &&
          (!entry.value || entry.value === value) &&
          (!entry.file || globToRegExp(entry.file).test(rel))
      );
      if (ignoreMatch) return "ignored";
      addFinding(rel, starts, match.index, rule, value, match[0], suggestion, extra);
      return "added";
    };

    let ignoredCount = 0;

    R_COLOR_VALUE.lastIndex = 0;
    for (const match of classText.matchAll(R_COLOR_VALUE)) {
      const value = match[1];
      if (!isColorValue(value) || value.includes("var(")) continue;
      const detail = suggestColorMatch(value, palette);
      let fix = null;
      const bracket = match[0].indexOf("-[");
      if (detail && bracket > 0) {
        fix = {
          start: match.index,
          end: match.index + match[0].length,
          text: match[0].slice(0, bracket) + "-" + detail.suggestion.slice(2),
          confidence: detail.distance < 2 ? "exact" : "near",
        };
      }
      const outcome = emit(match, "no-arbitrary-color", value, detail?.suggestion ?? null, { fix });
      if (outcome === "ignored") ignoredCount += 1;
    }

    R_ARBITRARY_SIZE.lastIndex = 0;
    for (const match of classText.matchAll(R_ARBITRARY_SIZE)) {
      const value = match[1];
      // 政策优先：声明了阈值就由它决定报不报，合规时静默（这正是规则的价值）。
      // 判不了（calc/var/%/em、负值）时 applies=false，退回通用规则，不静默放行。
      const prefix = match[0].slice(0, match[0].indexOf("-["));
      const verdict = classifySize(prefix, value, policy);
      if (verdict.applies) {
        if (!verdict.ok) {
          const outcome = emit(match, verdict.rule, value, verdict.suggestion, {
            policy: verdict.rule === RULE_RADIUS ? "radius" : "spacing",
            expected: verdict.expected,
            actual: verdict.actual,
            fix: verdict.suggestion
              ? {
                  start: match.index,
                  end: match.index + match[0].length,
                  text: verdict.suggestion,
                  confidence: "policy",
                }
              : null,
          });
          if (outcome === "ignored") ignoredCount += 1;
        }
        continue;
      }
      if (isPureColorValue(value) || isNonScaleValue(value)) continue;
      const outcome = emit(match, "no-arbitrary-size", value, null);
      if (outcome === "ignored") ignoredCount += 1;
    }

    R_STYLE_BLOCK.lastIndex = 0;
    for (const block of code.matchAll(R_STYLE_BLOCK)) {
      const blockStart = block.index ?? 0;
      const body = block[1] ?? "";
      // property.index 是相对 body 的；body 从 `{{` 之后开始。少加这段偏移会让
      // 行内颜色的定位（以及 fix 区间）整体前移 8 个字符。
      const bodyOffset = (block[0] ?? "").indexOf("{{") + 2;
      R_STYLE_COLOR.lastIndex = 0;
      for (const property of body.matchAll(R_STYLE_COLOR)) {
        const rawValue = property[3] ?? "";
        if (!isColorValue(rawValue) || rawValue.includes("var(")) continue;
        const value = extractColor(rawValue) ?? rawValue;
        const index = blockStart + bodyOffset + (property.index ?? 0);
        const fakeMatch = { index, 0: property[0] };
        const detail = suggestColorMatch(value, palette);
        // 只修「整个值就是一个颜色」的属性。boxShadow 这类组合值换掉整段会丢语义，
        // 宁可让人手工改。
        let fix = null;
        if (detail && isPureColorValue(rawValue)) {
          const colon = property[0].indexOf(":");
          const quoteAt = property[0].indexOf(property[2], colon + 1);
          if (quoteAt >= 0) {
            const start = index + quoteAt + 1;
            fix = {
              start,
              end: start + rawValue.length,
              text: "var(" + detail.suggestion + ")",
              confidence: detail.distance < 2 ? "exact" : "near",
            };
          }
        }
        const outcome = emit(fakeMatch, "no-inline-color", value, detail?.suggestion ?? null, { fix });
        if (outcome === "ignored") ignoredCount += 1;
      }
    }

    const hardcodedLevel = severity["no-hardcoded-color"] ?? "off";
    if (hardcodedLevel !== "off") {
      const codeLines = code.split(/\r?\n/);
      for (let index = 0; index < codeLines.length; index++) {
        const line = codeLines[index];
        if (line.includes("className") || line.includes("style") || line.includes("import "))
          continue;
        R_QUOTED.lastIndex = 0;
        for (const quoted of line.matchAll(R_QUOTED)) {
          const raw = quoted[2] ?? "";
          if (!isColorValue(raw)) continue;
          const value = extractColor(raw) ?? raw;
          const fakeMatch = { index: starts[index] + (quoted.index ?? 0), 0: quoted[0] };
          const outcome = emit(
            fakeMatch,
            "no-hardcoded-color",
            value,
            suggestColor(value, palette)
          );
          if (outcome === "ignored") ignoredCount += 1;
        }
      }
    }

    // 标记数可能大于实际命中数；以实际被抑制的 finding 为准
    summaryIgnored += ignoredCount;
  };

  const visitedDirs = new Set();
  const visit = (absolute, rel) => {
    let stat;
    try {
      stat = statSync(absolute);
    } catch (error) {
      errors.push({ file: rel || ".", message: String(error?.message ?? error) });
      return;
    }
    if (stat.isDirectory()) {
      // 符号链接成环（a -> b -> a）会让递归停不下来：真实路径只走一遍
      let real;
      try {
        real = realpathSync(absolute);
      } catch {
        real = absolute;
      }
      if (visitedDirs.has(real)) return;
      visitedDirs.add(real);
      let entries;
      try {
        entries = readdirSync(absolute);
      } catch (error) {
        errors.push({ file: rel || ".", message: String(error?.message ?? error) });
        return;
      }
      for (const entry of entries) {
        const childRel = rel && rel !== "." ? rel + "/" + entry : entry;
        if (isExcluded(childRel, exclude)) continue;
        visit(join(absolute, entry), childRel);
      }
      return;
    }
    if (!stat.isFile() || !SOURCE_EXT.test(absolute)) return;
    if (stat.size > MAX_FILE_SIZE) {
      skipped.push({ file: rel, reason: "too-large" });
      return;
    }
    scanFile(absolute, rel);
  };

  if (!effectiveInclude.length) {
    errors.push({ file: ".", message: "include 的路径都不存在或越出 root，未扫描任何文件" });
  }

  for (const entry of effectiveInclude) {
    const absolute = entry === "." ? root : join(root, entry);
    if (!existsSync(absolute)) continue;
    visit(absolute, entry === "." ? "" : toPosix(entry));
  }

  findings.sort((left, right) => {
    return (
      left.file.localeCompare(right.file) ||
      left.line - right.line ||
      left.column - right.column ||
      left.rule.localeCompare(right.rule) ||
      left.value.localeCompare(right.value)
    );
  });

  const warnings = findings.filter((finding) => finding.severity === "warn").length;
  const errorCount = findings.filter((finding) => finding.severity === "error").length;
  const generatedAt = (options.now instanceof Date ? options.now : new Date()).toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    tool: TOOL,
    toolVersion: VERSION,
    generatedAt,
    theme,
    config: {
      include: effectiveInclude,
      exclude: options.exclude ?? [],
      severity,
      rules: policy,
    },
    summary: {
      files: scannedFiles,
      errors: errorCount,
      warnings,
      ignored: summaryIgnored,
      skipped: skipped.length,
    },
    findings,
    skipped,
    errors,
  };
}

export function formatJson(result) {
  return JSON.stringify(result, null, 2);
}

export function formatHuman(result, options = {}) {
  const quiet = options.quiet === true;
  const lines = [];
  lines.push(
    "ztheme audit · " +
      result.summary.files +
      " 个文件 · " +
      result.summary.warnings +
      " 条告警 · " +
      result.summary.errors +
      " 条错误"
  );
  if (result.theme.slug) {
    lines.push(
      "主题 " +
        result.theme.slug +
        "（" +
        result.theme.source +
        (result.theme.suggestions ? "" : "，建议已关闭") +
        "）"
    );
  } else {
    lines.push("未指定主题：只报告漂移，不给 token 建议");
  }
  if (result.summary.ignored) lines.push("已忽略 " + result.summary.ignored + " 条");
  if (quiet) return lines.join("\n");

  let currentFile = null;
  const limit = options.limit ?? 10;
  for (const finding of result.findings.slice(0, limit)) {
    if (finding.file !== currentFile) {
      currentFile = finding.file;
      lines.push("");
      lines.push(finding.file);
    }
    lines.push(
      "  " +
        finding.line +
        ":" +
        finding.column +
        "  " +
        finding.severity +
        "  " +
        finding.rule +
        "  " +
        finding.evidence +
        (finding.expected ? "  （期望 " + finding.expected + "）" : "") +
        (finding.suggestion ? "  →  " + finding.suggestion : "")
    );
  }
  if (result.findings.length > limit) {
    lines.push("");
    lines.push("前 " + limit + " 条已展示；完整结果用 --json。");
  }
  if (result.errors.length) {
    lines.push("");
    lines.push("无法扫描 " + result.errors.length + " 个文件：");
    for (const error of result.errors.slice(0, 5)) {
      lines.push("  ! " + error.file + "：" + error.message);
    }
  }
  return lines.join("\n");
}
