/**
 * 有效背景合成：声明值 ≠ 渲染值。
 *
 * 起因：DSH 主题插件把纹理底图叠在内容下面（可见度最高 70%），同一段文字在不同
 * 像素位置的实际对比度并不相同；只看 token 的对比度是乐观值。这里先把多层半透明
 * 背景按 alpha 合成为一个等效底色，再在那个底色上算对比度。
 *
 * 目前只做纯计算层：浏览器侧接线需要真实 DOM，尚未实跑（见报告 §6）。
 */
import { wcagRatio, apcaLc, toSrgb255 } from "./contrast-apca";

export type Layer = { color: string; alpha?: number };

/** 把一层半透明色叠到不透明底上（source-over，sRGB 空间混合）。 */
export function compositeLayer(bottom: [number, number, number], top: [number, number, number], alpha: number): [number, number, number] {
  const a = Math.max(0, Math.min(1, alpha));
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)) as [number, number, number];
}

/**
 * 自底向上合成多层背景，返回等效不透明底色（#rrggbb）。
 * layers 顺序：底层在前、顶层在后。
 */
export function resolveEffectiveBackground(layers: Layer[], base: string): string | null {
  const b = toSrgb255(base);
  if (!b) return null;
  let acc: [number, number, number] = [b[0], b[1], b[2]];
  for (const layer of layers) {
    const c = toSrgb255(layer.color);
    if (!c) continue;
    acc = compositeLayer(acc, [c[0], c[1], c[2]], layer.alpha ?? 1);
  }
  const hex = acc.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  return "#" + hex;
}

export type CompositeReading = { background: string; wcag: number | null; lc: number | null };

/** 在合成底色上读对比度。 */
export function readContrastOnComposite(text: string, layers: Layer[], base: string): CompositeReading | null {
  const bg = resolveEffectiveBackground(layers, base);
  if (!bg) return null;
  return { background: bg, wcag: wcagRatio(text, bg), lc: apcaLc(text, bg) };
}
