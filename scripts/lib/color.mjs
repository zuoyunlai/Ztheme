/**
 * ztheme → DSH 转换器用的颜色原语（**唯一的颜色数学**）。
 *
 * 之前这些都内联在 scripts/ztheme-to-dsh.mjs 里，和 1200 行的抓取/映射/输出逻辑缠在一起，
 * 想给转换算法补单测就只能起子进程。抽出来后既可以直接断言，也有了两条钉住行为的锚：
 *
 *  - oklch → hex 与 WCAG 亮度交给 culori。对 data/theme-presets.json 的全部 hex 值（917 个）
 *    与 1470 个 oklch 采样点做过逐位比对，与原先手写公式完全一致（tests/color-lib.test.ts
 *    把这条一致性钉死）；
 *  - HSL ↔ hex 与 Lab 距离保留本地实现。面层阶梯的判据单位就是 HSL 明度加法
 *    （见 docs/specs/ztheme-surface-ladder.md §10），而 base 选取用的 Lab 是 D65 白点；
 *    换成 culori 的 hsl/lab 会引入舍入与白点口径差异，收益为零、风险不为零，
 *    所以由测试和 culori 交叉校验，而不是替换。
 */

import * as culori from "culori";

/** oklch(...) / #rgb / #rrggbb → 小写 #rrggbb；无法解析直接抛错（不静默跳过）。 */
export function oklchToHex(input) {
  const s = String(input).trim();
  if (/^#[0-9a-f]{3}$/i.test(s))
    return (
      "#" +
      s
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();

  const parsed = /^oklch\(/i.test(s) ? culori.parse(s) : undefined;
  if (!parsed) throw new Error("无法解析颜色：" + s);

  const { r, g, b } = culori.rgb(parsed);
  const to8 = (v) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return "#" + to8(r) + to8(g) + to8(b);
}

/** #rrggbb → CIELAB（D65 白点）。只用于挑 base 主题的欧氏距离。 */
export function srgbToLab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const [r, g, b] = ch;
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** #rrggbb → [h(0–360), s(0–1), l(0–1)]。阶梯判据与被判对象必须同单位，所以用它。 */
export function hslOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

/** 有彩色的强调色：饱和度够、不是纯明暗面。 */
export const isChromatic = (hex, minSat = 0.35) => {
  const [, s, l] = hslOf(hex);
  return s >= minSat && l >= 0.2 && l <= 0.9;
};

/** 相对亮度（WCAG）：对比度计算与「字亮还是暗」的判断都用它。 */
export function luminance(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const parsed = culori.parse(hex);
  if (!parsed) return null;
  const lum = culori.wcagLuminance(parsed);
  return typeof lum === "number" && !Number.isNaN(lum) ? lum : null;
}

/** WCAG 对比度；任一颜色非法返回 null（不当作 0，也不当作达标）。 */
export function contrastHex(a, b) {
  const [la, lb] = [luminance(a), luminance(b)];
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** hsl → #rrggbb。层序修补要用它：阶梯按 HSL 明度加法，往返必须同单位。 */
export function hslHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const enc = (v) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return "#" + enc(r) + enc(g) + enc(b);
}
