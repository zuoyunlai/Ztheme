/**
 * 字体栈（CSS `font-family` 值）的解析与格式化 —— 唯一真源。
 *
 * 为什么单独一个模块：这段逻辑原本在 4 处各写一遍（`utils/fonts` 的
 * extractFontFamily、`utils/theme-fonts` 的 getAppliedThemeFont、`scripts/check-fonts`
 * 的 familyOf、以及内联脚本里的一份），任何一处改判定规则都会与其它三处悄悄分叉。
 * 这里只放纯函数，不读写 DOM、不碰网络，内联脚本仍保留它自己那份（无法 import）。
 *
 * 术语（与 CSS Fonts 4 对齐）：
 * - 抽象族（`serif`/`sans-serif`/…）：UA 自己挑一个具体家族，写进栈里只是占位。
 * - UI 关键字（`system-ui`/`ui-*`）：指向“当前平台 UI 字体”，是有效回退项，不能丢。
 * - 具体家族：其余一切，例如 `Inter`。
 */

/** 必须由 UA 决定具体家族的抽象族；栈尾只该留一个。 */
export const ABSTRACT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
]);

/** 指向平台 UI 字体的关键字；它们本身不是家族名，但保留在栈里有意义。 */
export const UI_KEYWORDS = new Set([
  "system-ui",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
  "-apple-system",
  "blinkmacsystemfont",
]);

/** 不是“具体家族名”的全部关键字：抽象族 + UI 关键字。 */
export const GENERIC_FAMILIES = new Set([...ABSTRACT_FAMILIES, ...UI_KEYWORDS]);

/** 通用族关键字数组（可序列化给首屏内联脚本）。 */
export const GENERIC_FAMILY_LIST: readonly string[] = Object.freeze([...GENERIC_FAMILIES]);

/**
 * 栈里第一个具体家族名；可序列化（不依赖模块内常量）给内联脚本使用。
 * @param value font-family 字符串
 * @param genericFamilies 通用族关键字列表（小写）
 */
export function firstConcreteFamilyIn(
  value: unknown,
  genericFamilies: readonly string[]
): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parts = value.split(",");
  for (const part of parts) {
    const family = part.trim().replace(/^['"]|['"]$/g, "").trim();
    if (!family) continue;
    if (!genericFamilies.includes(family.toLowerCase())) return family;
  }
  return null;
}

/** 去掉包裹的引号与首尾空白。 */
export function unquoteFamily(family: string): string {
  return family.trim().replace(/^['"]|['"]$/g, "").trim();
}

/** 把一条 `font-family` 值拆成家族列表（去引号、去空项），保持原顺序。 */
export function parseStack(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  return value
    .split(",")
    .map(unquoteFamily)
    .filter(Boolean);
}

/** 判定衬线/无衬线时认的通用族（`monospace` 等其它抽象族不参与分类）。 */
export const SERIF_GENERIC_FAMILIES: ReadonlySet<string> = new Set(["serif", "ui-serif"]);
export const SANS_GENERIC_FAMILIES: ReadonlySet<string> = new Set([
  "sans-serif",
  "ui-sans-serif",
  "system-ui",
]);

/**
 * 系统默认衬线：直接用它等于「没在衬线上做选择」。
 *
 * 与 SERIF_GENERIC_FAMILIES 的区别：后者是 CSS 层面的抽象族（UA 决定具体家族），
 * 这里是有名字但毫无辨识度的默认字体。判定主题「是否真的选了衬线」时，
 * 两者都要排除。
 */
export const DEFAULT_SERIF_FAMILIES: ReadonlySet<string> = new Set(["times new roman"]);

/**
 * 判定「是否真的选了衬线」时，一律视为「没选」的家族名。
 *
 * 覆盖三类：CSS 抽象族（UA 决定具体家族）、UI 关键字（指向平台字体）、
 * 系统默认衬线（有名字但无辨识度）。
 */
const NON_SERIF_CHOICE_FAMILIES: ReadonlySet<string> = new Set([
  ...SERIF_GENERIC_FAMILIES,
  ...SANS_GENERIC_FAMILIES,
  "monospace",
  ...DEFAULT_SERIF_FAMILIES,
]);

export type FontCategory = "sans" | "serif";

/**
 * 按字体栈自身声明的通用族判定衬线/无衬线。
 * 不看令牌名：全衬线主题把 serif 栈放进 font-sans 是合法设计。
 * 返回 null 表示没有可辨认的 sans/serif 通用族（例如只有具体家族或 monospace）。
 */
export function fontCategoryOfFamilies(families: readonly string[]): FontCategory | null {
  const lower = families.map((family) => unquoteFamily(family).toLowerCase());
  if (lower.some((family) => SERIF_GENERIC_FAMILIES.has(family))) return "serif";
  if (lower.some((family) => SANS_GENERIC_FAMILIES.has(family))) return "sans";
  return null;
}

/** 单个字体栈字符串的衬线/无衬线分类；判不出返回 null。 */
export function fontCategoryOf(stack: unknown): FontCategory | null {
  if (typeof stack !== "string" || !stack.trim()) return null;
  return fontCategoryOfFamilies(parseStack(stack));
}

/** 栈里第一个家族名（可能本身就是抽象族）。 */
export function firstFamily(value: unknown): string | null {
  return parseStack(value)[0] ?? null;
}

/** 栈里第一个**具体**家族名；全是关键字时返回 null。 */
export function firstConcreteFamily(value: unknown): string | null {
  return firstConcreteFamilyIn(value, GENERIC_FAMILY_LIST);
}

/** 该项是否不是具体家族名（抽象族或 UI 关键字）。 */
export function isGenericFamily(family: string): boolean {
  return GENERIC_FAMILIES.has(unquoteFamily(family).toLowerCase());
}

/** 该项是否是抽象族（`serif` 等；UI 关键字不算）。 */
export function isAbstractFamily(family: string): boolean {
  return ABSTRACT_FAMILIES.has(unquoteFamily(family).toLowerCase());
}

/**
 * 字体栈里是否出现「等宽 / 代码类」关键字。
 *
 * 检索打分、预设标签派生、回归用例三处都要判断「这套是不是等宽风格」，
 * 判定口径必须一致：一个按整栈匹配、一个按首项匹配，会让同一套预设
 * 时而带「等宽字」标签、时而在检索里被当成非等宽。
 *
 * 这是**关键字启发式**，不是字体元数据查询：等宽字大多自带
 * mono / courier / code 词根，个别漏网的（如 Oxanium）由调用方另行处理。
 */
export function containsMonoKeyword(value: unknown): boolean {
  return typeof value === "string" && /mono|courier|code/i.test(value);
}

/**
 * 栈首是否「真的选了衬线」。
 *
 * 判据看**首项**（实际生效的那个家族）：它既不能是抽象族/UI 关键字，
 * 也不能是系统默认衬线（Times New Roman 有名字但没辨识度）。
 *
 * 为什么看首项而不是「首个具体家族」：首项才决定渲染结果。
 * `ui-serif, Georgia, …` 实际落地的是 ui-serif，按具体家族判会把
 * 「系统默认衬线」误当成「精选衬线」。
 */
export function leadsWithRealSerif(stack: unknown): boolean {
  const leading = firstFamily(stack);
  if (!leading) return false;
  return !NON_SERIF_CHOICE_FAMILIES.has(leading.toLowerCase());
}

/** 含空白/逗号的家族名加引号，其余原样；输出与调用方既有格式一致。 */
export function formatStack(families: readonly string[]): string {
  return families
    .map((family) => (/\s/.test(family) ? '"' + family + '"' : family))
    .join(", ");
}

/**
 * 按原顺序去重（大小写不敏感），保留首次出现的写法。
 * 同时去掉空白项。
 *
 * `dropAbstract` 只去掉抽象族（`serif`/`sans-serif`…），用于"把它们移到栈尾"的场景；
 * UI 关键字（`system-ui`/`ui-*`）默认保留——它们是有意义的回退项，不是占位符。
 */
export function dedupeFamilies(
  families: readonly string[],
  options: { dropAbstract?: boolean } = {}
): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of families) {
    const family = unquoteFamily(raw);
    if (!family) continue;
    if (options.dropAbstract && isAbstractFamily(family)) continue;
    const lower = family.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    kept.push(family);
  }
  return kept;
}
