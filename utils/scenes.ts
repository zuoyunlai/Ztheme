/**
 * 场景契约：读取 `data/scenes.json`、校验 schema、对示例源码做静态自检。
 *
 * 边界：只读源码文本，不启动浏览器、不解析 AST。静态自检只能证明
 * 「正确的写法出现过」，不能证明「渲染结果正确」，对外统一叫「契约自检」。
 *
 * 门禁脚本、`/r/scenes` 端点、预览清单一致性测试共用这里的实现。
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export type SceneVisibility = "public" | "internal";

export interface ScenePreviewConfig {
  /** tab = 顶部标签栏；menu = 「更多预览」下拉菜单 */
  placement: "tab" | "menu";
  /** 窄屏（< md）是否隐藏标签 */
  hideBelowMd?: boolean;
  /** 内容容器是否加 @container（影响场景内部响应式断点） */
  container?: boolean;
  scrollClassName?: string;
  frameClassName?: string;
  showScrollbar?: boolean;
}

export interface SceneConfig {
  id: string;
  label: string;
  entry: string;
  include: string[];
  intent: string;
  tokens: string[];
  components?: string[];
  states?: string[];
  cjkMin?: number;
  weight?: number;
  visibility?: SceneVisibility;
  distribution?: "registry:block";
  preview?: ScenePreviewConfig;
}

export interface ScenesConfig {
  $comment?: string;
  version: number;
  scenes: SceneConfig[];
}

export interface SceneFile {
  path: string;
  content: string;
}

export interface SceneResult {
  id: string;
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface ScenesSummary {
  total: number;
  passed: number;
  failed: number;
  errors: number;
  warnings: number;
}

export interface ScenesReport {
  scenes: SceneResult[];
  summary: ScenesSummary;
}

const ID_RE = /^[a-z][a-z0-9-]*$/;
const TOKEN_RE = /^[a-z][a-z0-9-]*$/;
const KNOWN_FIELDS = new Set([
  "id",
  "label",
  "entry",
  "include",
  "intent",
  "tokens",
  "components",
  "states",
  "cjkMin",
  "weight",
  "visibility",
  "distribution",
  "preview",
]);
const CJK_RE = /[\u4e00-\u9fa5]/g;
const COLOR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\bcolor-mix\(/;
const ARBITRARY_COLOR_RE =
  /(?:bg|text|border|ring|fill|stroke)-\[[^\]]*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(|oklch\(|color-mix\()[^\]]*\]/;

/**
 * token 词边界：允许一个语义前缀（`bg-` / `text-` / `border-`），
 * 但前缀只含字母，避免 `text-muted-foreground` 命中 `foreground`；
 * 同时单独支持 `--token`。前边界排除 `\w-`，避免从单词中间开始匹配。
 */
function tokenPattern(token: string): RegExp {
  const escaped = token.replace(/-/g, "\\-");
  return new RegExp(`(?<![\\w-])(?:[a-z]+-)?${escaped}(?![\\w-])|--${escaped}(?![\\w-])`);
}

export function globToRegExp(pattern: string): RegExp {
  let out = "^";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === undefined) break;
    if (char === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
    } else if (char === "?") {
      out += "[^/]";
    } else if (".+^$(){}[]|\\".includes(char)) {
      out += `\\${char}`;
    } else {
      out += char;
    }
  }
  return new RegExp(`${out}$`);
}

function requireString(value: unknown, where: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${where} 必须是非空字符串`);
  }
  return value;
}

function optionalStringArray(value: unknown, where: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${where} 必须是字符串数组`);
  }
  return value as string[];
}

function parseScenePreview(value: unknown, where: string): ScenePreviewConfig {
  if (value === undefined) {
    return {
      placement: "tab",
      hideBelowMd: false,
      container: false,
      scrollClassName: "",
      frameClassName: "",
      showScrollbar: false,
    };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${where} 必须是对象`);
  }
  const preview = value as Record<string, unknown>;
  const known = new Set([
    "placement",
    "hideBelowMd",
    "container",
    "scrollClassName",
    "frameClassName",
    "showScrollbar",
  ]);
  for (const key of Object.keys(preview)) {
    if (!known.has(key)) throw new Error(`${where} 未知字段 ${key}`);
  }
  const placement = preview.placement ?? "tab";
  if (placement !== "tab" && placement !== "menu") {
    throw new Error(`${where}.placement 只能是 tab / menu`);
  }
  // 输出时补齐默认值：生成文件里每个场景的 preview 形状一致，客户端无需可选链
  const result: ScenePreviewConfig = {
    placement,
    hideBelowMd: false,
    container: false,
    scrollClassName: "",
    frameClassName: "",
    showScrollbar: false,
  };
  for (const key of ["hideBelowMd", "container", "showScrollbar"] as const) {
    if (preview[key] === undefined) continue;
    if (typeof preview[key] !== "boolean") {
      throw new Error(`${where}.${key} 必须是布尔值`);
    }
    result[key] = preview[key] as boolean;
  }
  for (const key of ["scrollClassName", "frameClassName"] as const) {
    if (preview[key] === undefined) continue;
    if (typeof preview[key] !== "string") {
      throw new Error(`${where}.${key} 必须是字符串`);
    }
    result[key] = preview[key] as string;
  }
  return result;
}

export function parseScenesConfig(raw: unknown): { config: ScenesConfig; warnings: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("scenes.json 顶层必须是对象");
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== "number" || !Number.isInteger(obj.version)) {
    throw new Error("scenes.json 缺少整数 version");
  }
  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    throw new Error("scenes.json 的 scenes 必须是非空数组");
  }

  const warnings: string[] = [];
  const seen = new Set<string>();
  const scenes = obj.scenes.map((item, index) => {
    const where = `scenes[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`${where} 必须是对象`);
    }
    const scene = item as Record<string, unknown>;

    for (const key of Object.keys(scene)) {
      if (!KNOWN_FIELDS.has(key)) warnings.push(`${where} 未知字段 ${key}（已忽略）`);
    }

    const id = requireString(scene.id, `${where}.id`);
    if (!ID_RE.test(id)) throw new Error(`${where}.id 必须匹配 ${ID_RE}`);
    if (seen.has(id)) throw new Error(`${where}.id 重复：${id}`);
    seen.add(id);

    const label = requireString(scene.label, `${where}.label`);
    const entry = requireString(scene.entry, `${where}.entry`);
    const intent = requireString(scene.intent, `${where}.intent`);

    const include = optionalStringArray(scene.include, `${where}.include`);
    if (!include || include.length === 0) throw new Error(`${where}.include 必须是非空数组`);
    for (const pattern of include) {
      if (!/\.(tsx?|ts)$/.test(pattern)) {
        throw new Error(`${where}.include 只允许 .tsx / .ts：${pattern}`);
      }
    }

    const tokens = optionalStringArray(scene.tokens, `${where}.tokens`);
    if (!tokens || tokens.length === 0) throw new Error(`${where}.tokens 至少要有 1 个`);
    for (const token of tokens) {
      if (!TOKEN_RE.test(token)) throw new Error(`${where}.tokens 含非法 token：${token}`);
    }

    const components = optionalStringArray(scene.components, `${where}.components`);
    const states = optionalStringArray(scene.states, `${where}.states`);

    if (scene.cjkMin !== undefined) {
      if (typeof scene.cjkMin !== "number" || !Number.isInteger(scene.cjkMin) || scene.cjkMin < 0) {
        throw new Error(`${where}.cjkMin 必须是非负整数`);
      }
    }
    if (scene.weight !== undefined) {
      if (typeof scene.weight !== "number" || !Number.isInteger(scene.weight) || scene.weight < 1 || scene.weight > 5) {
        throw new Error(`${where}.weight 必须是 1–5 的整数`);
      }
    }
    if (scene.visibility !== undefined && scene.visibility !== "public" && scene.visibility !== "internal") {
      throw new Error(`${where}.visibility 只能是 public / internal`);
    }
    if (scene.distribution !== undefined && scene.distribution !== "registry:block") {
      throw new Error(`${where}.distribution 只能是 registry:block`);
    }

    return {
      id,
      label,
      entry,
      include,
      intent,
      tokens,
      components,
      states,
      cjkMin: (scene.cjkMin as number | undefined) ?? 0,
      weight: (scene.weight as number | undefined) ?? 3,
      visibility: (scene.visibility as SceneVisibility | undefined) ?? "public",
      distribution: scene.distribution as SceneConfig["distribution"],
      preview: parseScenePreview(scene.preview, `${where}.preview`),
    } satisfies SceneConfig;
  });

  return { config: { $comment: obj.$comment as string | undefined, version: obj.version, scenes }, warnings };
}

export function loadScenesConfig(root = process.cwd()): { config: ScenesConfig; warnings: string[] } {
  const file = join(root, "data", "scenes.json");
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`读不到或无法解析 ${file}：${(error as Error).message}`);
  }
  return parseScenesConfig(raw);
}

function walk(root: string, dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(root, rel));
    else if (/\.(tsx?|ts)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

function staticPrefix(pattern: string): string {
  const wildcard = pattern.search(/[*?]/);
  const head = wildcard === -1 ? pattern : pattern.slice(0, wildcard);
  const slash = head.lastIndexOf("/");
  return slash === -1 ? "" : head.slice(0, slash);
}

export function collectSceneFiles(root: string, include: string[]): SceneFile[] {
  const patterns = include.map(globToRegExp);
  // 根 glob 的静态前缀是空字符串，也必须从 root 开始遍历。
  const dirs = [...new Set(include.map(staticPrefix))];
  const paths = new Set<string>();
  for (const dir of dirs) {
    for (const path of walk(root, dir)) {
      if (patterns.some((re) => re.test(path))) paths.add(path);
    }
  }
  return [...paths].sort().map((path) => ({
    path,
    content: readFileSync(join(root, path), "utf8"),
  }));
}

function collectImports(text: string): Set<string> {
  const names = new Set<string>();
  for (const match of text.matchAll(/import\s+([\s\S]*?)\s+from\s+["'][^"']+["']/g)) {
    const clause = match[1]?.trim();
    if (!clause) continue;
    const named = clause.match(/\{([\s\S]*?)\}/);
    const namedBody = named?.[1];
    if (namedBody) {
      for (const part of namedBody.split(",")) {
        const name = part
          .trim()
          .replace(/^type\s+/, "")
          .split(/\s+as\s+/)[0]
          ?.trim();
        if (name) names.add(name);
      }
    }
    const rest = clause.replace(/\{[\s\S]*?\}/, "").replace(/,/g, " ").trim();
    const defaultName = rest.split(/\s+/)[0];
    if (defaultName && defaultName !== "type") names.add(defaultName);
  }
  return names;
}

export function evaluateScene(scene: SceneConfig, files: SceneFile[]): SceneResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const text = files.map((file) => file.content).join("\n");

  const entryFile = files.find((file) => file.path === scene.entry);
  if (!entryFile) errors.push(`S8 entry 不存在：${scene.entry}`);
  if (files.length === 0) errors.push(`S8 include 没有匹配到文件：${scene.include.join(", ")}`);

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      const hardcoded = line.match(COLOR_LITERAL_RE);
      if (hardcoded) errors.push(`S1 ${file.path}:${index + 1} 硬编码颜色 ${hardcoded[0]}`);
      const arbitrary = line.match(ARBITRARY_COLOR_RE);
      if (arbitrary) errors.push(`S2 ${file.path}:${index + 1} 任意色值 ${arbitrary[0]}`);
    });
  }

  for (const token of scene.tokens) {
    if (!tokenPattern(token).test(text)) errors.push(`S3 缺少 token 覆盖：${token}`);
  }

  const imported = collectImports(text);
  for (const component of scene.components ?? []) {
    if (!imported.has(component)) errors.push(`S4 缺少组件 import：${component}`);
  }

  const cjkMin = scene.cjkMin ?? 0;
  if (cjkMin > 0) {
    const cjkCount = (text.match(CJK_RE) ?? []).length;
    if (cjkCount < cjkMin) errors.push(`S5 CJK 字符不足：${cjkCount} / ${cjkMin}`);
  }

  for (const state of scene.states ?? []) {
    if (!text.includes(`${state}:`)) warnings.push(`S6 缺少交互状态：${state}`);
  }

  if (entryFile) {
    const headings = [...entryFile.content.matchAll(/<h([1-6])/g)].map((match) => Number(match[1]));
    const h1Count = headings.filter((level) => level === 1).length;
    if (h1Count > 1) warnings.push(`S7 entry 内有 ${h1Count} 个 h1`);
    let seenH2 = false;
    for (const level of headings) {
      if (level === 2) seenH2 = true;
      if (level === 3 && !seenH2) {
        warnings.push("S7 出现 h3 之前没有 h2");
        break;
      }
    }
  }

  return { id: scene.id, ok: errors.length === 0, errors, warnings };
}

export function checkScenes(root = process.cwd()): ScenesReport {
  const { config } = loadScenesConfig(root);
  const scenes = config.scenes.map((scene) => evaluateScene(scene, collectSceneFiles(root, scene.include)));
  const summary = scenes.reduce<ScenesSummary>(
    (acc, scene) => {
      acc.total += 1;
      if (scene.ok) acc.passed += 1;
      else acc.failed += 1;
      acc.errors += scene.errors.length;
      acc.warnings += scene.warnings.length;
      return acc;
    },
    { total: 0, passed: 0, failed: 0, errors: 0, warnings: 0 }
  );
  return { scenes, summary };
}

export function contractsFor(scene: SceneConfig): string[] {
  const ids = ["S1 no-hardcoded-color", "S2 no-arbitrary-color", "S3 token-usage", "S4 component-coverage"];
  if ((scene.cjkMin ?? 0) > 0) ids.push("S5 cjk-coverage");
  if ((scene.states ?? []).length > 0) ids.push("S6 state-coverage");
  ids.push("S7 heading-order", "S8 entry-reachable");
  return ids;
}

export interface PublicScene {
  id: string;
  label: string;
  intent: string;
  tokens: string[];
  components: string[];
  states: string[];
  cjkMin: number;
  entry: string;
  preview: string;
  contracts: string[];
  note: string;
}

export function toPublicScene(scene: SceneConfig, baseUrl: string): PublicScene {
  return {
    id: scene.id,
    label: scene.label,
    intent: scene.intent,
    tokens: scene.tokens,
    components: scene.components ?? [],
    states: scene.states ?? [],
    cjkMin: scene.cjkMin ?? 0,
    entry: scene.entry,
    preview: `${baseUrl.replace(/\/$/, "")}/editor/theme?p=${scene.id}`,
    contracts: contractsFor(scene),
    note: "静态自检：只证明正确写法出现过，不证明渲染结果",
  };
}

export function publicScenes(root = process.cwd()): SceneConfig[] {
  const { config } = loadScenesConfig(root);
  return config.scenes.filter((scene) => (scene.visibility ?? "public") === "public");
}
