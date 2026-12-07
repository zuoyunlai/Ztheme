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
]);

/** 不是“具体家族名”的全部关键字：抽象族 + UI 关键字。 */
export const GENERIC_FAMILIES = new Set([...ABSTRACT_FAMILIES, ...UI_KEYWORDS]);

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

/** 栈里第一个家族名（可能本身就是抽象族）。 */
export function firstFamily(value: unknown): string | null {
  return parseStack(value)[0] ?? null;
}

/** 栈里第一个**具体**家族名；全是关键字时返回 null。 */
export function firstConcreteFamily(value: unknown): string | null {
  return parseStack(value).find((family) => !isGenericFamily(family)) ?? null;
}

/** 该项是否不是具体家族名（抽象族或 UI 关键字）。 */
export function isGenericFamily(family: string): boolean {
  return GENERIC_FAMILIES.has(unquoteFamily(family).toLowerCase());
}

/** 该项是否是抽象族（`serif` 等；UI 关键字不算）。 */
export function isAbstractFamily(family: string): boolean {
  return ABSTRACT_FAMILIES.has(unquoteFamily(family).toLowerCase());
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
