/**
 * 颜色解析（零依赖）。
 *
 * 只做 audit 建议需要的事：把 hex / rgb / hsl / oklch 转成 OKLab，再比较距离。
 * 判定原则与 utils/contrast-check.ts 保持一致：无法解析、半透明、transparent、
 * color-mix 一律返回 null —— 不猜、不静默当黑色。
 */

/** @typedef {{ l: number, a: number, b: number }} Oklab */

const clamp01 = (value) => Math.min(1, Math.max(0, value));

const NAMED = {
  white: [1, 1, 1],
  black: [0, 0, 0],
};

const srgbToLinear = (channel) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/**
 * sRGB（0..1）→ OKLab。
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {Oklab}
 */
function srgbToOklab(r, g, b) {
  const lr = srgbToLinear(clamp01(r));
  const lg = srgbToLinear(clamp01(g));
  const lb = srgbToLinear(clamp01(b));

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    l: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

function hslToRgb(hue, saturation, lightness) {
  const h = ((hue % 360) + 360) % 360;
  const s = clamp01(saturation);
  const l = clamp01(lightness);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return [r + m, g + m, b + m];
}

function parseNumber(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  if (raw.endsWith("%")) {
    const n = Number(raw.slice(0, -1));
    return Number.isFinite(n) ? n / 100 : null;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function parseAlpha(parts) {
  // parts 里最后一个可能是 alpha（用 / 分隔）；无 alpha 视为 1
  if (!parts.length) return 1;
  const alpha = parseNumber(parts[parts.length - 1]);
  if (alpha === null) return null;
  return alpha <= 1 ? alpha : alpha / 100;
}

/** @returns {Oklab | null} */
function parseHex(raw) {
  const match = /^#([0-9a-f]{3,8})$/i.exec(raw);
  if (!match) return null;
  let hex = match[1].toLowerCase();
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split("")
      .map((char) => char + char)
      .join("");
  }
  if (hex.length !== 6 && hex.length !== 8) return null;

  const alpha = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
  if (alpha < 1) return null;

  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return srgbToOklab(r, g, b);
}

/** @returns {Oklab | null} */
function parseRgb(raw) {
  const match = /^rgba?\(([\s\S]+)\)$/i.exec(raw);
  if (!match) return null;

  const [body, ...alphaParts] = match[1].split("/");
  const tokens = body
    .trim()
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length !== 3) return null;

  const alpha = parseAlpha(alphaParts.length ? alphaParts : []);
  if (alpha === null || alpha < 1) return null;

  const channels = tokens.map((token) => {
    if (token.endsWith("%")) {
      const n = Number(token.slice(0, -1));
      return Number.isFinite(n) ? (n / 100) * 255 : null;
    }
    const n = Number(token);
    return Number.isFinite(n) ? n : null;
  });
  if (channels.some((value) => value === null)) return null;

  const [r, g, b] = channels;
  return srgbToOklab(r / 255, g / 255, b / 255);
}

/** @returns {Oklab | null} */
function parseHsl(raw) {
  const match = /^hsla?\(([\s\S]+)\)$/i.exec(raw);
  if (!match) return null;

  const [body, ...alphaParts] = match[1].split("/");
  const tokens = body
    .trim()
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length !== 3) return null;

  const alpha = parseAlpha(alphaParts.length ? alphaParts : []);
  if (alpha === null || alpha < 1) return null;

  const hue = Number(tokens[0].replace(/deg$/i, ""));
  const saturation = parseNumber(tokens[1]);
  const lightness = parseNumber(tokens[2]);
  if (!Number.isFinite(hue) || saturation === null || lightness === null) return null;

  const [r, g, b] = hslToRgb(hue, saturation, lightness);
  return srgbToOklab(r, g, b);
}

/** @returns {Oklab | null} */
function parseOklch(raw) {
  const match = /^oklch\(([\s\S]+)\)$/i.exec(raw);
  if (!match) return null;

  const [body, ...alphaParts] = match[1].split("/");
  const tokens = body
    .trim()
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (tokens.length !== 3) return null;

  const alpha = parseAlpha(alphaParts.length ? alphaParts : []);
  if (alpha === null || alpha < 1) return null;

  const lightness = parseNumber(tokens[0]);
  const chroma = parseNumber(tokens[1]);
  const hue = Number(tokens[2].replace(/deg$/i, ""));
  if (lightness === null || chroma === null || !Number.isFinite(hue)) return null;
  if (lightness < 0 || lightness > 1 || chroma < 0) return null;

  const radians = (hue * Math.PI) / 180;
  return {
    l: lightness,
    a: chroma * Math.cos(radians),
    b: chroma * Math.sin(radians),
  };
}

/**
 * 解析任意 CSS 颜色为 OKLab；无法判定时返回 null。
 * @param {unknown} input
 * @returns {Oklab | null}
 */
export function parseColor(input) {
  if (typeof input !== "string") return null;
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  if (raw === "transparent" || raw === "currentcolor" || raw === "none") return null;
  if (raw.startsWith("color-mix(")) return null;

  const named = NAMED[raw];
  if (named) return srgbToOklab(named[0], named[1], named[2]);

  if (raw.startsWith("#")) return parseHex(raw);
  if (raw.startsWith("rgb")) return parseRgb(raw);
  if (raw.startsWith("hsl")) return parseHsl(raw);
  if (raw.startsWith("oklch")) return parseOklch(raw);
  return null;
}

/**
 * OKLab 距离（×100，便于用 2/10 这类阈值表达）。
 * @param {Oklab} left
 * @param {Oklab} right
 */
export function deltaE(left, right) {
  const dl = left.l - right.l;
  const da = left.a - right.a;
  const db = left.b - right.b;
  return Math.sqrt(dl * dl + da * da + db * db) * 100;
}
