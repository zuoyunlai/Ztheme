import * as culori from "culori";

import { contrastRatio } from "./contrast-check";

/**
 * 编辑器面板用的对比度（**不再自带一份数学**）。
 *
 * 历史：这里曾用 culori 自己算亮度，于是同一份配色在「面板」与「门禁/服务端」两条链路上
 * 可能给出不同结论（面板认 hsl/命名色，服务端旧实现不认）。现在统一委托给
 * utils/contrast-check.ts 的唯一实现；本文件只负责把结果格式化成面板要的字符串。
 *
 * 保留 `getLuminance` 的导出形态是因为它曾被外部引用；内部同样走唯一实现。
 */
export function getContrastRatio(color1: string, color2: string): string {
  const ratio = contrastRatio(color1, color2);
  // 无法判定时返回空串：面板据此显示「N/A」，而不是伪装成 1.00 或 21.00
  if (ratio === null) return "";
  return ratio.toFixed(2);
}

/** 颜色是否可被判定（面板用它区分「不达标」与「没法判」）。 */
export function isJudged(color1: string, color2: string): boolean {
  return contrastRatio(color1, color2) !== null;
}

/** 兼容旧调用：返回 WCAG 相对亮度，0–1；无法解析返回 null（不再用 0 冒充黑）。 */
export function luminanceOf(color: string): number | null {
  let parsed: culori.Color | undefined;
  try {
    parsed = culori.parse(color);
  } catch {
    parsed = undefined;
  }
  if (!parsed) return null;
  const alpha = (parsed as { alpha?: number }).alpha;
  if (typeof alpha === "number" && alpha < 1) return null;
  const lum = culori.wcagLuminance(parsed);
  return typeof lum === "number" && !Number.isNaN(lum) ? lum : null;
}

/** 结果内容是否相同：面板用它避免用新数组触发无意义重渲染。 */
export function areContrastResultsEqual(
  a: readonly { id: string; contrastRatio: number }[],
  b: readonly { id: string; contrastRatio: number }[]
): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      item.id === other.id &&
      Object.is(item.contrastRatio, other.contrastRatio)
    );
  });
}
