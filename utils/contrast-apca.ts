/**
 * APCA 感知对比度（SAPC-98G-4g）——WCAG 之外的第二道门。
 *
 * 为什么单独成文件：utils/contrast-check.ts 的 WCAG 路径已被门禁与测试锁定，
 * 这里刻意不碰它，避免批次引入行为变化。两套实现共用同一份阈值真源
 * （data/preset-checks.json 的 apca 段），但数学彼此独立。
 *
 * 存在的理由（2026-11-27 实测）：42 套预设 420 组配对里，WCAG 放行但
 * APCA 正文级（|Lc| < 60）不达标的有 33 组，且全部集中在 dark 模式 ——
 * WCAG 的比值公式在暗底上系统性高估感知对比度。
 */

import * as culori from "culori";

type StylesLike =
  | {
      light?: Record<string, unknown>;
      dark?: Record<string, unknown>;
      brands?: Record<string, { light?: Record<string, unknown>; dark?: Record<string, unknown> }>;
    }
  | undefined;
export type ContrastPair = [foreground: string, background: string, min: number];

const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;
const SCALE = 1.14;
const LO_OFF = 0.027;
const LO_CLIP = 0.1;
const DELTA_Y_MIN = 0.0005;

/** 正文级门槛缺省值；真源在 preset-checks.json 的 apca.minLc。 */
export const APCA_MIN_LC_BODY = 60;

// 数字必须完整匹配；parseFloat 不能再截断重复小数点或尾随垃圾。
const DECIMAL = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const RGB_COLOR_RE = new RegExp(
  `^rgba?\\(\\s*(${DECIMAL})[\\s,]+(${DECIMAL})[\\s,]+(${DECIMAL})(?:\\s*(?:,\\s*|/\\s*)(${DECIMAL}%?))?\\s*\\)$`,
  "i"
);
const OKLCH_COLOR_RE = new RegExp(
  `^oklch\\(\\s*(${DECIMAL})(%?)\\s+(${DECIMAL})\\s+(${DECIMAL})(?:\\s*\\/\\s*(${DECIMAL}%?))?\\s*\\)$`,
  "i"
);

/** 半透明色没有底色就算不出真实对比度：与 WCAG 路径一样记 unknown，而不是把 alpha 丢掉。 */
function alphaOf(raw: string | undefined): number {
  if (raw === undefined) return 1;
  return raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);
}

/** 任意颜色 → sRGB 分量（0–255）。支持 hex / rgb / hsl / 命名色 / oklch；半透明返回 null。 */
export function toSrgb255(input: unknown): [number, number, number] | null {
  if (typeof input !== "string") return null;
  const s = input.trim();

  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (!h) return null;
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  const rgb = s.match(RGB_COLOR_RE);
  if (rgb) {
    const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    const alpha = alphaOf(rgb[4]);
    if (![...channels, alpha].every(Number.isFinite)) return null;
    if (alpha < 1) return null;
    return channels as [number, number, number];
  }

  const ok = s.match(OKLCH_COLOR_RE);
  if (ok) {
    const rawL = Number(ok[1]);
    const C = Number(ok[3]);
    const hue = Number(ok[4]);
    const alpha = alphaOf(ok[5]);
    if (![rawL, C, hue, alpha].every(Number.isFinite)) return null;
    if (alpha < 1) return null;

    const L = ok[2] === "%" ? rawL / 100 : rawL;
    const H = (hue * Math.PI) / 180;
    const a = C * Math.cos(H);
    const b = C * Math.sin(H);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l3 = l_ ** 3, m3 = m_ ** 3, s3 = s_ ** 3;
    const lin = [
      4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
      -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
      -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
    ];
    const out = lin.map((x) => {
      const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(x, 0), 1 / 2.4) - 0.055;
      return Math.max(0, Math.min(1, v)) * 255;
    });
    if (!out.every(Number.isFinite)) return null;
    return out as [number, number, number];
  }

  // hsl()/hsla() 与 CSS 命名色交给 culori：这两类格式在主题里合法，
  // 之前直接落到 return null，导致 WCAG（culori 口径）放行而 APCA 静默跳过。
  if (/^(hsla?\(|[a-z]+$)/i.test(s)) {
    const parsed = culori.parse(s);
    if (!parsed) return null;
    const alpha = parsed.alpha ?? 1;
    if (alpha < 1) return null;
    const converted = culori.converter("rgb")(parsed);
    const out: [number, number, number] = [
      converted.r * 255,
      converted.g * 255,
      converted.b * 255,
    ];
    return out.every(Number.isFinite) ? out : null;
  }

  return null;
}

/** APCA 的 Y：直接对编码后的 sRGB 取 2.4 次幂，不做 WCAG 的分段线性化。 */
function apcaY(rgb: [number, number, number]): number {
  const r = Math.pow(Math.max(0, Math.min(255, rgb[0])) / 255, 2.4);
  const g = Math.pow(Math.max(0, Math.min(255, rgb[1])) / 255, 2.4);
  const b = Math.pow(Math.max(0, Math.min(255, rgb[2])) / 255, 2.4);
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
}

/**
 * APCA 亮度对比度（Lc，约 −108…106）。
 * 前景比背景亮为负值（深字压浅底），反之正值（浅字压深底）。
 */
export function apcaLc(fg: unknown, bg: unknown): number | null {
  const a = toSrgb255(fg);
  const b = toSrgb255(bg);
  if (!a || !b) return null;

  let txt = apcaY(a);
  let bgY = apcaY(b);
  txt = txt > BLK_THRS ? txt : txt + Math.pow(BLK_THRS - txt, BLK_CLMP);
  bgY = bgY > BLK_THRS ? bgY : bgY + Math.pow(BLK_THRS - bgY, BLK_CLMP);
  if (Math.abs(bgY - txt) < DELTA_Y_MIN) return 0;

  let out: number;
  if (bgY > txt) {
    out = (Math.pow(bgY, 0.56) - Math.pow(txt, 0.57)) * SCALE;
    out = out < LO_CLIP ? 0 : out - LO_OFF;
  } else {
    out = (Math.pow(bgY, 0.65) - Math.pow(txt, 0.62)) * SCALE;
    out = out > -LO_CLIP ? 0 : out + LO_OFF;
  }
  return out * 100;
}

/** WCAG 比值（与 contrast-check.ts 同口径，供 C3-c 自己判「WCAG 是否已放行」）。 */
export function wcagRatio(fg: unknown, bg: unknown): number | null {
  const a = toSrgb255(fg);
  const b = toSrgb255(bg);
  if (!a || !b) return null;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const la = 0.2126 * lin(a[0]) + 0.7152 * lin(a[1]) + 0.0722 * lin(a[2]);
  const lb = 0.2126 * lin(b[0]) + 0.7152 * lin(b[1]) + 0.0722 * lin(b[2]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export type ApcaFinding = { mode: string; pair: string; wcag: number; lc: number };

/**
 * C3-c：WCAG 已放行、但 APCA 未达角色门槛的配对。
 * 已经 WCAG 不过的不重复报 —— 那是 C3-a/C3-b 的事。
 */
/** 某个配对要求的 Lc 门槛：可给固定数字，也可给按配对键解析的函数（角色表）。 */
export type MinLcResolver = number | ((pairKey: string) => number);

export function evaluateThemeContrastApca(
  styles: StylesLike,
  pairs: ContrastPair[],
  minLc: MinLcResolver = APCA_MIN_LC_BODY
): ApcaFinding[] {
  const out: ApcaFinding[] = [];

  const evaluateSet = (mode: string, vars: Record<string, unknown>) => {
    for (const [fg, bg, min] of pairs) {
      const ratio = wcagRatio(vars[fg], vars[bg]);
      if (ratio === null || ratio < min) continue;
      const lc = apcaLc(vars[fg], vars[bg]);
      if (lc === null) continue;
      const abs = Math.abs(lc);
      const need = typeof minLc === "function" ? minLc(fg + "/" + bg) : minLc;
      if (abs >= need) continue;
      out.push({ mode, pair: fg + "/" + bg, wcag: ratio, lc: abs });
    }
  };

  evaluateSet("light", styles?.light ?? {});
  evaluateSet("dark", styles?.dark ?? {});
  for (const [brandId, brand] of Object.entries(styles?.brands ?? {})) {
    if (!brand) continue;
    evaluateSet(`brand:${brandId} light`, brand.light ?? {});
    evaluateSet(`brand:${brandId} dark`, brand.dark ?? {});
  }

  return out;
}
