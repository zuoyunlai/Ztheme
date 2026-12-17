/**
 * 主题应用核心（客户端 applyThemeToElement 与首屏内联脚本共用）。
 *
 * 为什么要独立成纯 JS：
 * - components/theme-script.tsx 的内联脚本不能 import 打包后的模块，
 *   只能把函数源码（Function.prototype.toString）与字面量塞进字符串；
 * - 因此这里的函数必须**自包含**（不引用模块级常量/外部 import），
 *   由调用方把 commonKeys / 默认样式 / 通用字体族作为参数或字面量传入。
 *
 * 口径（与 applyThemeToElement 一致）：
 * - common styles 一律取 light（含字体、圆角、阴影参数等）；
 * - 其余颜色/令牌取当前 mode；
 * - 阴影派生变量（--shadow-*）由当前 mode 合并默认后的样式计算；
 * - 颜色值按原样写入 CSS 变量（不做 HSL 变换），首屏与 hydration 后完全一致。
 */

/**
 * 数值格式化（复刻 colorFormatter 的 formatNumber：整数不带小数，其余保留 4 位）。
 * 顶层函数，供内联脚本序列化。
 * @param {number} num
 * @returns {number | string}
 */
export function formatNumber(num) {
  if (!num) return "0";
  return num % 1 === 0 ? num : num.toFixed(4);
}

/**
 * sRGB(0-255) → HSL 三元组 [h, s, l]，其中 s/l 为 0..1。
 * 顶层函数，供内联脚本序列化。
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {[number, number, number]}
 */
export function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

/**
 * 把 CSS 颜色转成 `h s% l%`（供阴影色拼 `hsl(h s% l% / opacity)`）。
 * 自包含实现：支持 hex / rgb(a) / hsl(a) / oklch 与少量常用命名色。
 * 阴影色只用于阴影透明度叠加，不参与对比度判定（对比度走 color-core.mjs）。
 * @param {unknown} color
 * @returns {string}
 */
export function formatHslTriplet(color) {
  const input = typeof color === "string" ? color.trim() : "";
  if (!input) return String(color);
  const lower = input.toLowerCase();

  const NAMED = {
    black: [0, 0, 0],
    white: [255, 255, 255],
    red: [255, 0, 0],
    green: [0, 128, 0],
    blue: [0, 0, 255],
    yellow: [255, 255, 0],
    orange: [255, 165, 0],
    purple: [128, 0, 128],
    gray: [128, 128, 128],
    grey: [128, 128, 128],
    transparent: [0, 0, 0],
  };

  let rgb = NAMED[lower] ?? null;
  let directHsl = null;
  let m;

  if (!rgb) {
    if ((m = lower.match(/^#([0-9a-f]{3,8})$/))) {
      let hex = m[1];
      if (hex.length === 3 || hex.length === 4) {
        hex =
          hex[0] + hex[0] +
          hex[1] + hex[1] +
          hex[2] + hex[2] +
          (hex.length === 4 ? hex[3] + hex[3] : "");
      }
      if (hex.length === 6 || hex.length === 8) {
        rgb = [
          parseInt(hex.slice(0, 2), 16),
          parseInt(hex.slice(2, 4), 16),
          parseInt(hex.slice(4, 6), 16),
        ];
      }
    } else if ((m = lower.match(/^rgba?\(([^)]+)\)$/))) {
      const parts = m[1].replace(/\//g, " ").split(/[,\s]+/).filter(Boolean);
      if (parts.length >= 3) {
        const r = parts[0].endsWith("%") ? parseFloat(parts[0]) * 2.55 : parseFloat(parts[0]);
        const g = parts[1].endsWith("%") ? parseFloat(parts[1]) * 2.55 : parseFloat(parts[1]);
        const b = parts[2].endsWith("%") ? parseFloat(parts[2]) * 2.55 : parseFloat(parts[2]);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) rgb = [r, g, b];
      }
    } else if ((m = lower.match(/^hsla?\(([^)]+)\)$/))) {
      const parts = m[1].replace(/\//g, " ").split(/[,\s]+/).filter(Boolean);
      if (parts.length >= 3) {
        const h = parseFloat(parts[0]);
        const s = parseFloat(parts[1]);
        const l = parseFloat(parts[2]);
        if (Number.isFinite(h) && Number.isFinite(s) && Number.isFinite(l)) {
          directHsl = [h, s, l];
        }
      }
    } else if ((m = lower.match(/^oklch\(([^)]+)\)$/))) {
      const parts = m[1].replace(/\//g, " ").split(/[,\s]+/).filter(Boolean);
      if (parts.length >= 3) {
        let L = parseFloat(parts[0]);
        if (parts[0].endsWith("%")) L /= 100;
        let C = parseFloat(parts[1]);
        if (parts[1].endsWith("%")) C = (C / 100) * 0.4;
        const H = parseFloat(parts[2]);
        if (Number.isFinite(L) && Number.isFinite(C) && Number.isFinite(H)) {
          const rad = (H * Math.PI) / 180;
          const a = C * Math.cos(rad);
          const b = C * Math.sin(rad);
          const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
          const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
          const s_ = L - 0.0894841775 * a - 1.291485548 * b;
          const l3 = l_ * l_ * l_;
          const m3 = m_ * m_ * m_;
          const s3 = s_ * s_ * s_;
          let rLin = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
          let gLin = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
          let bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
          rLin = Math.max(0, Math.min(1, rLin));
          gLin = Math.max(0, Math.min(1, gLin));
          bLin = Math.max(0, Math.min(1, bLin));
          const r = rLin <= 0.0031308 ? 12.92 * rLin : 1.055 * Math.pow(rLin, 1 / 2.4) - 0.055;
          const g = gLin <= 0.0031308 ? 12.92 * gLin : 1.055 * Math.pow(gLin, 1 / 2.4) - 0.055;
          const bl = bLin <= 0.0031308 ? 12.92 * bLin : 1.055 * Math.pow(bLin, 1 / 2.4) - 0.055;
          rgb = [r * 255, g * 255, bl * 255];
        }
      }
    }
  }

  if (directHsl) {
    return (
      formatNumber(directHsl[0]) +
      " " +
      formatNumber(directHsl[1]) +
      "% " +
      formatNumber(directHsl[2]) +
      "%"
    );
  }
  if (!rgb) return input;
  const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  return (
    formatNumber(hsl[0]) +
    " " +
    formatNumber(hsl[1] * 100) +
    "% " +
    formatNumber(hsl[2] * 100) +
    "%"
  );
}

/**
 * 由合并默认后的某模式样式生成 --shadow-* 变量表。
 * 自包含函数（依赖 formatHslTriplet / formatNumber，内联脚本会把三者源码一起注入）。
 * @param {Record<string, unknown>} styles
 * @returns {Record<string, string>}
 */
export function buildShadowMap(styles) {
  const s = styles ?? {};
  const shadowColor = s["shadow-color"];
  const hsl = formatHslTriplet(shadowColor);
  const offsetX = s["shadow-offset-x"];
  const offsetY = s["shadow-offset-y"];
  const blur = s["shadow-blur"];
  const spread = s["shadow-spread"];
  const opacity = parseFloat(s["shadow-opacity"]);
  const color05 = `hsl(${hsl} / ${(opacity * 0.5).toFixed(2)})`;
  const color10 = `hsl(${hsl} / ${(opacity * 1.0).toFixed(2)})`;
  const color25 = `hsl(${hsl} / ${(opacity * 2.5).toFixed(2)})`;
  const spread2 = (parseFloat(spread?.replace("px", "") ?? "0") - 1).toString() + "px";

  return {
    "shadow-2xs": `${offsetX} ${offsetY} ${blur} ${spread} ${color05}`,
    "shadow-xs": `${offsetX} ${offsetY} ${blur} ${spread} ${color05}`,
    "shadow-2xl": `${offsetX} ${offsetY} ${blur} ${spread} ${color25}`,
    "shadow-sm": `${offsetX} ${offsetY} ${blur} ${spread} ${color10}, ${offsetX} 1px 2px ${spread2} ${color10}`,
    shadow: `${offsetX} ${offsetY} ${blur} ${spread} ${color10}, ${offsetX} 1px 2px ${spread2} ${color10}`,
    "shadow-md": `${offsetX} ${offsetY} ${blur} ${spread} ${color10}, ${offsetX} 2px 4px ${spread2} ${color10}`,
    "shadow-lg": `${offsetX} ${offsetY} ${blur} ${spread} ${color10}, ${offsetX} 4px 6px ${spread2} ${color10}`,
    "shadow-xl": `${offsetX} ${offsetY} ${blur} ${spread} ${color10}, ${offsetX} 8px 10px ${spread2} ${color10}`,
  };
}

/**
 * 合并默认样式并拆分 light / 当前 mode。
 * 自包含函数：供客户端与内联脚本共用。
 */
export function resolveThemeStyles(themeStyles, mode, defaultLight, defaultDark) {
  const light = { ...defaultLight, ...(themeStyles?.light ?? {}) };
  const modeBase = mode === "dark" ? defaultDark : defaultLight;
  const modeStyles = { ...modeBase, ...(themeStyles?.[mode] ?? {}) };
  return { light, modeStyles };
}

/**
 * 生成某一 mode 下要写入 root 的全部 CSS 变量（顺序：common → 颜色/其他 → 阴影）。
 * 自包含函数（依赖 resolveThemeStyles / buildShadowMap / formatHslTriplet）。
 * @returns {Record<string, string>}
 */
export function collectThemeCssVars(themeStyles, mode, commonKeys, defaultLight, defaultDark) {
  const { light, modeStyles } = resolveThemeStyles(themeStyles, mode, defaultLight, defaultDark);
  const commonSet = new Set(commonKeys);
  const vars = {};

  // common styles 一律取 light（与 applyThemeToElement 的既有口径一致）
  for (const key of commonKeys) {
    const value = light[key];
    if (typeof value === "string") vars[key] = value;
  }
  // 颜色/其他令牌取当前 mode
  for (const [key, value] of Object.entries(modeStyles)) {
    if (commonSet.has(key)) continue;
    if (typeof value === "string") vars[key] = value;
  }
  // 阴影派生变量（基于当前 mode 合并后的样式）
  const shadows = buildShadowMap(modeStyles);
  for (const [key, value] of Object.entries(shadows)) {
    vars[key] = value;
  }
  return vars;
}
