/**
 * APCA / WCAG 色彩数学 —— .mjs 单一实现。
 *
 * 为什么要单独一个文件：门禁脚本是纯 node ESM，import 不了 TS；
 * 以前 utils/contrast-apca.ts 和 check-presets.mjs 各写一份，靠注释「同口径」保证一致，
 * 没有任何机制拦截漂移。现在 .mjs 侧收敛到这里，TS 侧保留一份，
 * 两者由 data/apca-parity.json 的快照锚定（scripts/check-parity.mjs 与 tests/apca.test.ts 双向校验）。
 */

export const APCA_VERSION = "0.0.98G-4g";

export function toSrgb255(input) {
  if (typeof input !== "string") return null;
  const s = input.trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = s.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
  if (rgb) return [parseFloat(rgb[1]), parseFloat(rgb[2]), parseFloat(rgb[3])];
  const ok = s.match(/^oklch\(\s*([\d.]+%?)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
  if (ok) {
    const L = ok[1].endsWith("%") ? parseFloat(ok[1]) / 100 : parseFloat(ok[1]);
    const C = parseFloat(ok[2]);
    const H = parseFloat(ok[3]) * (Math.PI / 180);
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
    return lin.map((x) => {
      const g = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(x, 0), 1 / 2.4) - 0.055;
      return Math.max(0, Math.min(1, g)) * 255;
    });
  }
  return null;
}

export function wcagRatio(fg, bg) {
  const a = toSrgb255(fg);
  const b = toSrgb255(bg);
  if (!a || !b) return null;
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const la = 0.2126 * lin(a[0]) + 0.7152 * lin(a[1]) + 0.0722 * lin(a[2]);
  const lb = 0.2126 * lin(b[0]) + 0.7152 * lin(b[1]) + 0.0722 * lin(b[2]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function apcaLc(fg, bg) {
  const a = toSrgb255(fg);
  const b = toSrgb255(bg);
  if (!a || !b) return null;
  const y = (c) => {
    const r = Math.pow(Math.max(0, Math.min(255, c[0])) / 255, 2.4);
    const g = Math.pow(Math.max(0, Math.min(255, c[1])) / 255, 2.4);
    const bb = Math.pow(Math.max(0, Math.min(255, c[2])) / 255, 2.4);
    return 0.2126729 * r + 0.7151522 * g + 0.072175 * bb;
  };
  let txt = y(a);
  let bgY = y(b);
  txt = txt > 0.022 ? txt : txt + Math.pow(0.022 - txt, 1.414);
  bgY = bgY > 0.022 ? bgY : bgY + Math.pow(0.022 - bgY, 1.414);
  if (Math.abs(bgY - txt) < 0.0005) return 0;
  let out;
  if (bgY > txt) {
    out = (Math.pow(bgY, 0.56) - Math.pow(txt, 0.57)) * 1.14;
    out = out < 0.1 ? 0 : out - 0.027;
  } else {
    out = (Math.pow(bgY, 0.65) - Math.pow(txt, 0.62)) * 1.14;
    out = out > -0.1 ? 0 : out + 0.027;
  }
  return out * 100;
}

/** 按 apca 配置（roles + pairRoles）解析某一配对的 Lc 门槛。 */
export function minLcForPair(apcaCfg, pairKey) {
  const roleId = apcaCfg?.pairRoles?.[pairKey];
  const role = (apcaCfg?.roles ?? []).find((r) => r.id === roleId);
  return role?.minLc ?? apcaCfg?.minLc ?? 60;
}
