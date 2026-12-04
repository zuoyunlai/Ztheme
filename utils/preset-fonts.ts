import type { ThemePreset } from "@/types/theme";

/**
 * 给预设的字体栈补中文回退。
 *
 * 为什么在读取处做而不是手改 42 套的字符串：源文件里的 `Inter, sans-serif` 是
 * 一套主题「声明了什么」的一部分，手工改 126 处既容易漏，也会让下一次新增预设
 * 重新踩同一个坑。这里在导出时统一补一次，判定（utils/cjk-check.ts）看到的
 * 就是实际会写进 CSS 的栈。
 *
 * 只动 font-sans / font-serif：CJK 等宽字体生态很小，font-mono 保持原样，
 * 中文在代码块里落到系统等宽是更常见也更可接受的行为。
 */

const GENERIC = new Set(["sans-serif", "serif", "monospace", "cursive", "fantasy"]);

/** 与 Tailwind / shadcn 的默认栈一致：缺令牌时声明的就是现在实际生效的那一套。 */
const DEFAULT_SANS = "ui-sans-serif, system-ui, sans-serif";
const DEFAULT_SERIF = "ui-serif, Georgia, serif";

const CHAINS: Record<"sans" | "serif", string[]> = {
  // Ztheme Han 是随包分发的 Noto Sans SC 子集（约 440KB），放最前保证跨平台中文一致；
  // 子集外的生僻字/用户输入回退到后面的系统字体。
  sans: ["Ztheme Han", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Noto Sans CJK SC"],
  serif: ["Ztheme Han Serif", "Songti SC", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC"],
};

const unquote = (family: string) =>
  family
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .trim();
const format = (family: string) => (/\s/.test(family) ? '"' + family + '"' : family);

export function withCjkStack(value: string, kind: "sans" | "serif"): string {
  if (typeof value !== "string" || !value.trim()) return value;

  const kept: string[] = [];
  const seen = new Set<string>();

  for (const raw of value.split(",")) {
    const family = unquote(raw);
    if (!family) continue;
    const lower = family.toLowerCase();
    if (GENERIC.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    kept.push(family);
  }

  for (const family of CHAINS[kind]) {
    const lower = family.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    kept.push(family);
  }

  kept.push(kind === "serif" ? "serif" : "sans-serif");
  return kept.map(format).join(", ");
}

function withFonts(mode: ThemePreset["styles"]["light"]): ThemePreset["styles"]["light"] {
  const next = { ...mode };
  const sans = next["font-sans"];
  const serif = next["font-serif"];
  next["font-sans"] = withCjkStack(
    typeof sans === "string" && sans.trim() ? sans : DEFAULT_SANS,
    "sans"
  );
  next["font-serif"] = withCjkStack(
    typeof serif === "string" && serif.trim() ? serif : DEFAULT_SERIF,
    "serif"
  );
  return next;
}

/** 返回新对象，不改入参；亮暗两套都要补，否则切到暗色又丢回退。 */
export function applyCjkFallbacks(
  presets: Record<string, ThemePreset>
): Record<string, ThemePreset> {
  const out: Record<string, ThemePreset> = {};
  for (const [slug, preset] of Object.entries(presets)) {
    out[slug] = {
      ...preset,
      styles: {
        light: withFonts(preset.styles.light),
        dark: withFonts(preset.styles.dark),
      },
    };
  }
  return out;
}
