/**
 * 主题对比度评估（服务端用）。
 *
 * 刻意做成**零依赖纯函数**：pairs/thresholds 由调用方传入（真源是
 * data/preset-checks.json → PRESET_CHECKS），这样它可以被 publishTheme、
 * 规则接口、以及命令行脚本共用，也不必为测试起 Next。
 */
import { PRESET_CHECKS } from "./preset-rules";

export type ContrastPair = [foreground: string, background: string, min: number];

export type ContrastReport = {
  /** 低于边界（默认 2.6）：真读不清，值得修 */
  fails: string[];
  /** 边界到阈值之间：肉眼基本看不出，仅提示 */
  warns: string[];
};

type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> } | undefined;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** 任意颜色 → 相对亮度（WCAG）。支持 #rgb/#rrggbb/oklch()/rgb()。 */
export function luminance(input: unknown): number | null {
  if (typeof input !== "string") return null;
  const s = input.trim();

  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const chan = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
    const r = chan(parseInt(h.slice(0, 2), 16));
    const g = chan(parseInt(h.slice(2, 4), 16));
    const b = chan(parseInt(h.slice(4, 6), 16));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const ok = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*[\d.]+%?\s*)?\)$/i);
  if (ok) {
    const L = ok[2] === "%" ? parseFloat(ok[1]) / 100 : parseFloat(ok[1]);
    const C = parseFloat(ok[3]);
    const H = (parseFloat(ok[4]) * Math.PI) / 180;
    const a = C * Math.cos(H);
    const b = C * Math.sin(H);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l3 = l_ ** 3, m3 = m_ ** 3, s3 = s_ ** 3;
    const R = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
    const G = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
    const B = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
    return 0.2126 * clamp01(R) + 0.7152 * clamp01(G) + 0.0722 * clamp01(B);
  }

  const rgb = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (rgb) {
    const chan = (v: number) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * chan(parseFloat(rgb[1])) + 0.7152 * chan(parseFloat(rgb[2])) + 0.0722 * chan(parseFloat(rgb[3]));
  }

  return null;
}

export function contrastRatio(fg: unknown, bg: unknown): number | null {
  const a = luminance(fg);
  const b = luminance(bg);
  if (a === null || b === null) return null;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** 按给定配对跑一遍，分「建议修 / 边界」两档。 */
export function evaluateThemeContrast(
  styles: StylesLike,
  pairs: ContrastPair[],
  boundary = 2.6
): ContrastReport {
  const fails: string[] = [];
  const warns: string[] = [];

  for (const [mode, vars] of [
    ["light", styles?.light ?? {}],
    ["dark", styles?.dark ?? {}],
  ] as const) {
    for (const [fg, bg, min] of pairs) {
      const ratio = contrastRatio(vars[fg], vars[bg]);
      if (ratio === null) continue;
      const label = `${mode} ${fg}/${bg}=${ratio.toFixed(2)}`;
      if (min >= 4.5 && ratio < min) fails.push(`${label} < ${min}（正文级）`);
      else if (ratio < min) {
        if (ratio < boundary) fails.push(`${label} < ${boundary}`);
        else warns.push(`${label}（${boundary}–${min} 边界）`);
      }
    }
  }

  return { fails, warns };
}

/**
 * 按站点契约（data/preset-checks.json）跑一遍对比度。
 *
 * 抽出来是为了让「保存时提示」和「发布时提示」「规则接口」共用同一份阈值，
 * 而不是在三个地方各写一遍配对与边界值。
 */
export function summarizeThemeContrast(styles: StylesLike): ContrastReport {
  return evaluateThemeContrast(styles, PRESET_CHECKS.pairs, PRESET_CHECKS.boundary);
}

