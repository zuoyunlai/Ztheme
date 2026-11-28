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

function checkToken(styles: StylesLike, token: string, want: "sans" | "serif") {
  const stack = fontStackOf(styles, token);
  const name = "cjk-" + want;
  if (!stack) {
    return { name, ok: false, detail: "缺 " + token + "（没有声明就谈不上中文回退）" };
  }
  const families = familiesOf(stack);
  const generic = genericOf(families);
  if (generic !== want) {
    return {
      name,
      ok: false,
      detail: token + " 的通用族是 " + generic + "，与要求的 " + want + " 不一致",
    };
  }
  const pool = want === "sans" ? SANS_FAMILIES : SERIF_FAMILIES;
  const hit = families.find((family) => pool.has(family));
  if (!hit) {
    return {
      name,
      ok: false,
      detail: token + " 只有拉丁回退，中文会落到系统默认字体：" + stack,
    };
  }
  return { name, ok: true, detail: token + " 含中文回退 " + hit };
}

export type CjkReport = {
  ok: boolean;
  checks: { name: string; ok: boolean; detail: string }[];
};

export function analyzeCjk(styles: StylesLike): CjkReport {
  const checks = [
    checkToken(styles, "font-sans", "sans"),
    checkToken(styles, "font-serif", "serif"),
  ];
  return { ok: checks.every((check) => check.ok), checks };
}
