/**
 * 主题 CSS 序列化。
 *
 * TOKENS 只决定「常见令牌的排列顺序」和 AGENTS.md 的展示清单，不是导出过滤器：
 * chart-* / sidebar-* / shadow-* / tracking / spacing 等令牌必须全量落盘。
 * 否则 init/add 生成的 CSS 与锁文件（全量）对不上，upgrade 会把缺失误判为本地手改。
 */
export const TOKENS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground",
  "primary", "primary-foreground", "secondary", "secondary-foreground",
  "muted", "muted-foreground", "accent", "accent-foreground",
  "destructive", "destructive-foreground", "border", "input", "ring",
  "radius", "font-sans", "font-serif", "font-mono",
];

const present = (value) => value !== undefined && value !== null && value !== "";

/** 常见令牌按既有顺序，其余令牌按名字排序追加：旧输出保持不变，新令牌不丢。 */
const orderedKeys = (vars) => {
  const known = TOKENS.filter((t) => present(vars[t]));
  const rest = Object.keys(vars)
    .filter((key) => !TOKENS.includes(key) && present(vars[key]))
    .sort();
  return [...known, ...rest];
};

const block = (selector, vars) => {
  const lines = orderedKeys(vars).map((key) => "  --" + key + ": " + String(vars[key]) + ";");
  return selector + " {\n" + lines.join("\n") + "\n}";
};

export const toCss = (slug, item, base) => {
  const cssVars = item.cssVars ?? {};
  return [
    "/* ztheme: " + slug + " —— 由 " + base + "/r/themes/" + slug + " 生成，勿手改 */",
    block(":root", cssVars.light ?? {}),
    "",
    block(".dark", cssVars.dark ?? {}),
    "",
  ].join("\n");
};
