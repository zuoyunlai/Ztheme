import { CJK_FONTS, SYSTEM_CJK_FONTS, cjkFallbackFor } from "@/lib/cjk-fonts";

/**
 * CJK 就绪判定：主题声明的字体栈里，有没有「对应类别」的中文回退。
 *
 * 为什么只判这一条：主题令牌里有 font-sans / font-serif，没有 line-height，
 * 也没有 font-display——后两者属于应用 CSS 与字体加载方式，不在主题契约内，
 * 硬判只会制造假信号。行高与 font-display 放到项目侧（CLI）另判。
 *
 * 判定口径是「能不能落到一个显式的中文家族」，不是「好不好看」：
 * - sans 栈必须带一个无衬线中文家族（苹方 / 雅黑 / Noto Sans CJK…）
 * - serif 栈必须带一个衬线中文家族（宋体 / Noto Serif CJK…）
 * 类别不匹配（serif 栈里只写雅黑）同样算不通过，因为那会把宋体标题换成黑体。
 */

const SERIF_GENERIC = new Set(["serif", "ui-serif"]);
const SANS_GENERIC = new Set(["sans-serif", "ui-sans-serif", "system-ui"]);

const SANS_FAMILIES = new Set<string>();
const SERIF_FAMILIES = new Set<string>();

const clean = (value: string) =>
  value
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .trim()
    .toLowerCase();

for (const font of [...CJK_FONTS, ...SYSTEM_CJK_FONTS]) {
  if (font.category === "sans-serif") SANS_FAMILIES.add(font.family.toLowerCase());
  if (font.category === "serif") SERIF_FAMILIES.add(font.family.toLowerCase());
}

// 回退链里还有几个不在字体清单里的家族（例如 Hiragino Sans GB），一并认作合法回退。
for (const family of cjkFallbackFor("sans-serif").split(",")) {
  const name = clean(family);
  if (!SANS_GENERIC.has(name)) SANS_FAMILIES.add(name);
}
for (const family of cjkFallbackFor("serif").split(",")) {
  const name = clean(family);
  if (!SERIF_GENERIC.has(name)) SERIF_FAMILIES.add(name);
}

function familiesOf(stack: string): string[] {
  return stack.split(",").map(clean).filter(Boolean);
}

function genericOf(families: string[]): "sans" | "serif" | "other" {
  if (families.some((family) => SERIF_GENERIC.has(family))) return "serif";
  if (families.some((family) => SANS_GENERIC.has(family))) return "sans";
  return "other";
}

type StylesLike =
  { light?: Record<string, unknown>; dark?: Record<string, unknown> } | null | undefined;

function fontStackOf(styles: StylesLike, token: string): string | null {
  const light = styles?.light?.[token];
  const dark = styles?.dark?.[token];
  const value = typeof light === "string" && light.trim() ? light : dark;
  return typeof value === "string" && value.trim() ? value : null;
}

/** 单个字体栈是否已带同类中文回退（回填脚本用它决定「不用改」）。 */
export function stackCjkOk(stack: string): boolean {
  const families = familiesOf(stack);
  const generic = genericOf(families);
  if (generic === "other") return false;
  const pool = generic === "sans" ? SANS_FAMILIES : SERIF_FAMILIES;
  return families.some((family) => pool.has(family));
}

/** 单个字体栈的判定：按栈自己的通用族选中文回退池，而不是按令牌名。 */
function judgeStack(token: string, stack: string) {
  const families = familiesOf(stack);
  // 全衬线主题把 serif 栈放进 font-sans 是合法设计，只要它的中文回退也是衬线即可。
  const generic = genericOf(families);
  if (generic === "other") {
    return { ok: false, detail: token + " 没有 serif / sans-serif 通用族，判不了中文回退该用哪一类" };
  }
  const pool = generic === "sans" ? SANS_FAMILIES : SERIF_FAMILIES;
  const hit = families.find((family) => pool.has(family));
  if (!hit) {
    return {
      ok: false,
      detail: token + " 是 " + generic + " 栈，但没有同类中文回退，中文会落到系统默认字体：" + stack,
    };
  }
  return { ok: true, detail: token + " 含" + (generic === "sans" ? "无衬线" : "衬线") + "中文回退 " + hit };
}

/** light/dark 各自声明了的字体栈：dark 覆盖字体栈是合法的，所以两档都要过同一关。 */
function declaredStacks(styles: StylesLike, token: string) {
  const declared: { mode: "light" | "dark"; stack: string }[] = [];
  for (const mode of ["light", "dark"] as const) {
    const value = styles?.[mode]?.[token];
    if (typeof value === "string" && value.trim()) declared.push({ mode, stack: value });
  }
  return declared;
}

function checkToken(styles: StylesLike, token: string, name: string) {
  const declared = declaredStacks(styles, token);
  if (!declared.length) {
    return { name, ok: false, detail: "缺 " + token + "（没有声明就谈不上中文回退）" };
  }
  const judged = declared.map(({ mode, stack }) => ({ mode, ...judgeStack(token, stack) }));
  // 只有一档声明时保持原来的单行文案；两档都声明时标明是哪一档的问题。
  const detail = judged
    .map((result) => (declared.length > 1 ? result.mode + "：" : "") + result.detail)
    .join("；");
  return { name, ok: judged.every((result) => result.ok), detail };
}

export type CjkReport = {
  ok: boolean;
  checks: { name: string; ok: boolean; detail: string }[];
};

export function analyzeCjk(styles: StylesLike): CjkReport {
  const checks = [
    checkToken(styles, "font-sans", "cjk-sans"),
    checkToken(styles, "font-serif", "cjk-serif"),
  ];
  return { ok: checks.every((check) => check.ok), checks };
}

export type ProjectCjkReport = {
  /** 是否声明了任一字体令牌；false 时调用方应跳过，而不是判失败 */
  declared: boolean;
  ok: boolean;
  checks: CjkReport["checks"];
};

/**
 * 项目侧（CLI check --file / 用户自己的 globals.css）用：只判**声明了**的令牌。
 *
 * 主题层要求两项都声明；项目 CSS 常只写 `--font-sans`，甚至完全不写字体变量
 * （字体由 Tailwind 配置决定）。把「没声明」算成失败，会制造一批与项目无关的红。
 */
export function analyzeCjkForProject(styles: StylesLike): ProjectCjkReport {
  const checks: CjkReport["checks"] = [];
  if (fontStackOf(styles, "font-sans")) {
    checks.push(checkToken(styles, "font-sans", "cjk-sans"));
  }
  if (fontStackOf(styles, "font-serif")) {
    checks.push(checkToken(styles, "font-serif", "cjk-serif"));
  }
  if (checks.length === 0) return { declared: false, ok: true, checks: [] };
  return { declared: true, ok: checks.every((check) => check.ok), checks };
}
