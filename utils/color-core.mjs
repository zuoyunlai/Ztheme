/**
 * 颜色核心（站点 TS 与门禁 .mjs 共用的唯一颜色数学）。
 *
 * 历史问题：WCAG 判定在 utils/contrast-check.ts、APCA 在 utils/contrast-apca.ts、
 * 门禁脚本在 scripts/lib/apca.mjs 各有一份颜色解析，且解析能力已经分叉
 * （.mjs 侧不认 hsl/命名色、忽略 alpha）。现在统一走 culori 解析，
 * 所有入口只从这里取「颜色 → sRGB / 亮度 / WCAG 比值 / APCA Lc」。
 *
 * 约定：无法解析、transparent、半透明（alpha < 1）、color-mix 一律返回 null，
 * 由调用方记入 unknown，绝不静默当成黑色或跳过。
 * 唯一例外是 toOklchIgnoringAlpha：判定颜色自身的色相/色度/明度时忽略 alpha；
 * 对比度没有例外，半透明色叠在什么底色上未知。
 */
import * as culori from "culori";

export const APCA_VERSION = "0.0.98G-4g";

/** 正文级门槛缺省值；真源在 data/preset-checks.json 的 apca.minLc。 */
export const APCA_MIN_LC_BODY = 60;

const clamp01 = (value) => Math.max(0, Math.min(1, value));

/**
 * 解析成 culori 颜色；不可判定返回 null。
 * @param {unknown} input
 * @param {{ ignoreAlpha?: boolean }} [options]
 *   ignoreAlpha：保留 0 < alpha < 1 的半透明色，只给「颜色自身属性」的判定用。
 */
function parseColor(input, { ignoreAlpha = false } = {}) {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw) return null;
  if (raw.toLowerCase() === "transparent") return null;

  let parsed;
  try {
    parsed = culori.parse(raw);
  } catch {
    return null;
  }
  if (!parsed) return null;

  const alpha = parsed.alpha;
  if (typeof alpha === "number" && alpha < 1) {
    // 半透明色需要底色才能算对比度；全透明没有颜色可言，即使 ignoreAlpha 也不判定
    if (!ignoreAlpha || alpha <= 0) return null;
  }
  return parsed;
}

/** 解析成不透明 culori 颜色；不可判定返回 null。 */
function parseOpaque(input) {
  return parseColor(input);
}

/**
 * 是否是语法可解析的 CSS 颜色字面量（允许带 alpha；transparent 与 color-mix 除外）。
 * 用于「值像不像颜色」的结构门禁，不参与对比度/面层计算。
 * @param {unknown} input
 * @returns {boolean}
 */
export function isParseableColor(input) {
  if (typeof input !== "string") return false;
  const raw = input.trim();
  if (!raw || raw.toLowerCase() === "transparent" || /^color-mix\(/i.test(raw)) return false;
  try {
    return Boolean(culori.parse(raw));
  } catch {
    return false;
  }
}

/**
 * 任意 CSS 颜色 → 不透明 sRGB 分量（0–255）。
 * 无法解析 / 半透明 / transparent 返回 null。
 * @param {unknown} input
 * @returns {[number, number, number] | null}
 */
export function toSrgb255(input) {
  const parsed = parseOpaque(input);
  if (!parsed) return null;

  let converted;
  try {
    converted = culori.converter("rgb")(parsed);
  } catch {
    return null;
  }
  if (
    !converted ||
    typeof converted.r !== "number" ||
    typeof converted.g !== "number" ||
    typeof converted.b !== "number"
  ) {
    return null;
  }

  const out = [converted.r * 255, converted.g * 255, converted.b * 255];
  if (!out.every(Number.isFinite)) return null;
  return /** @type {[number, number, number]} */ (out);
}

/**
 * 任意颜色 → WCAG 相对亮度（0..1）。
 * 返回 null 表示无法判定：调用方必须把它记进 unknown，而不是当成 0 或跳过。
 * @param {unknown} input
 * @returns {number | null}
 */
export function luminance(input) {
  const parsed = parseOpaque(input);
  if (!parsed) return null;
  try {
    const lum = culori.wcagLuminance(parsed);
    if (typeof lum !== "number" || Number.isNaN(lum)) return null;
    return clamp01(lum);
  } catch {
    return null;
  }
}

/** culori 颜色 → OKLab（l 0..1，a/b 约 −0.4..0.4）；转换失败返回 null。 */
function oklabOf(parsed) {
  try {
    const converted = culori.converter("oklab")(parsed);
    if (
      !converted ||
      !Number.isFinite(converted.l) ||
      !Number.isFinite(converted.a) ||
      !Number.isFinite(converted.b)
    ) {
      return null;
    }
    return { l: converted.l, a: converted.a, b: converted.b };
  } catch {
    return null;
  }
}

/** OKLab → OKLCH（c ≥ 0，h 0..360）；消色差颜色返回 h = 0。 */
function oklchOf(lab) {
  const c = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: lab.l, c, h };
}

/**
 * 任意颜色 → OKLab（l 0..1，a/b 约 −0.4..0.4）。
 * 无法解析 / 半透明返回 null。
 * @param {unknown} input
 * @returns {{ l: number, a: number, b: number } | null}
 */
export function toOklab(input) {
  const parsed = parseOpaque(input);
  return parsed ? oklabOf(parsed) : null;
}

/**
 * 任意颜色 → OKLCH（l 0..1，c ≥ 0，h 0..360）。
 * 色相由 OKLab 的 a/b 计算，消色差颜色返回 h = 0。
 * @param {unknown} input
 * @returns {{ l: number, c: number, h: number } | null}
 */
export function toOklch(input) {
  const lab = toOklab(input);
  return lab ? oklchOf(lab) : null;
}

/**
 * 任意颜色 → OKLCH，忽略 0 < alpha < 1：色相/色度/明度是颜色自身的属性，不受 alpha 影响。
 * 这是「半透明一律 null」约定的唯一例外，只用于判定颜色自身属性；
 * 对比度不能用它（半透明色叠在什么底色上未知），仍走 toOklch / contrastRatio。
 * transparent 与 alpha = 0 仍返回 null。
 * @param {unknown} input
 * @returns {{ l: number, c: number, h: number } | null}
 */
export function toOklchIgnoringAlpha(input) {
  const parsed = parseColor(input, { ignoreAlpha: true });
  if (!parsed) return null;
  const lab = oklabOf(parsed);
  return lab ? oklchOf(lab) : null;
}

/**
 * 两个颜色之间的 OKLab 欧氏距离（×100，JND 约 2）。
 * 任一颜色无法解析 / 半透明返回 null。
 * @param {unknown} a
 * @param {unknown} b
 * @returns {number | null}
 */
export function oklabDeltaE(a, b) {
  const x = toOklab(a);
  const y = toOklab(b);
  if (!x || !y) return null;
  return Math.sqrt((x.l - y.l) ** 2 + (x.a - y.a) ** 2 + (x.b - y.b) ** 2) * 100;
}

/**
 * WCAG 对比度；任一颜色无法判定返回 null。
 * @param {unknown} fg
 * @param {unknown} bg
 * @returns {number | null}
 */
export function contrastRatio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  if (a === null || b === null) return null;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** WCAG 比值的别名：APCA / 策略 / 求解路径沿用旧名字。 */
export const wcagRatio = contrastRatio;

/**
 * 给 unknown 项写人话原因：调用方拿它给用户/agent 解释「为什么没验」。
 * @param {unknown} input
 * @returns {string}
 */
export function unknownReason(input) {
  if (input === undefined || input === null) return "缺值";
  if (typeof input !== "string") return "不是字符串";
  const s = input.trim();
  if (!s) return "空值";
  if (s.toLowerCase() === "transparent") return "transparent 没有底色";
  if (/^color-mix\(/i.test(s)) return "color-mix 暂不支持解析";
  let parsed;
  try {
    parsed = culori.parse(s);
  } catch {
    parsed = undefined;
  }
  const alpha = parsed && parsed.alpha;
  if (parsed && typeof alpha === "number" && alpha < 1) return "半透明色需要底色";
  return "无法解析的颜色";
}

const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;
const SCALE = 1.14;
const LO_OFF = 0.027;
const LO_CLIP = 0.1;
const DELTA_Y_MIN = 0.0005;

/** APCA 的 Y：直接对编码后的 sRGB 取 2.4 次幂，不做 WCAG 的分段线性化。 */
function apcaY(rgb) {
  const r = Math.pow(Math.max(0, Math.min(255, rgb[0])) / 255, 2.4);
  const g = Math.pow(Math.max(0, Math.min(255, rgb[1])) / 255, 2.4);
  const b = Math.pow(Math.max(0, Math.min(255, rgb[2])) / 255, 2.4);
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
}

/**
 * APCA 亮度对比度（Lc，约 −108…106）。
 * 前景比背景亮为负值（深字压浅底），反之正值（浅字压深底）。
 * @param {unknown} fg
 * @param {unknown} bg
 * @returns {number | null}
 */
export function apcaLc(fg, bg) {
  const a = toSrgb255(fg);
  const b = toSrgb255(bg);
  if (!a || !b) return null;

  let txt = apcaY(a);
  let bgY = apcaY(b);
  txt = txt > BLK_THRS ? txt : txt + Math.pow(BLK_THRS - txt, BLK_CLMP);
  bgY = bgY > BLK_THRS ? bgY : bgY + Math.pow(BLK_THRS - bgY, BLK_CLMP);
  if (Math.abs(bgY - txt) < DELTA_Y_MIN) return 0;

  let out;
  if (bgY > txt) {
    out = (Math.pow(bgY, 0.56) - Math.pow(txt, 0.57)) * SCALE;
    out = out < LO_CLIP ? 0 : out - LO_OFF;
  } else {
    out = (Math.pow(bgY, 0.65) - Math.pow(txt, 0.62)) * SCALE;
    out = out > -LO_CLIP ? 0 : out + LO_OFF;
  }
  return out * 100;
}

/**
 * 按 apca 配置（roles + pairRoles）解析某一配对的 Lc 门槛。
 * @param {{ pairRoles?: Record<string, string>, roles?: Array<{ id: string, minLc?: number }>, minLc?: number } | undefined} apcaCfg
 * @param {string} pairKey
 * @returns {number}
 */
export function minLcForPair(apcaCfg, pairKey) {
  const roleId = apcaCfg?.pairRoles?.[pairKey];
  const role = (apcaCfg?.roles ?? []).find((r) => r.id === roleId);
  return role?.minLc ?? apcaCfg?.minLc ?? APCA_MIN_LC_BODY;
}
