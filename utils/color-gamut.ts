/**
 * OKLCH → sRGB 色域收口。
 *
 * 独立成文件（零依赖）是为了能被 node 直接跑测试，也便于 color-converter 复用。
 *
 * 为什么不交给 culori.formatHex：那条路逐通道截断，越界颜色会漂色相。
 * 这里改为二分找最大可行色度 —— 明度与色相不动，只降饱和度。
 *
 * 实测（2026-11-27）：42 套预设 2704 个 oklch 值里 52 个越界（1.9%）。
 */

const inSrgb = (L: number, C: number, H: number, eps = 1e-4): boolean => {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return rgb.every((v) => v >= -eps && v <= 1 + eps);
};

export const isInSrgb = inSrgb;

/** 返回落在 sRGB 内的最大色度；已在内则原样返回。 */
export const clampChromaToSrgb = (L: number, C: number, H: number): number => {
  if (!Number.isFinite(C) || C <= 0) return 0;
  if (inSrgb(L, C, H)) return C;
  let lo = 0;
  let hi = C;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inSrgb(L, mid, H)) lo = mid;
    else hi = mid;
  }
  return lo;
};
