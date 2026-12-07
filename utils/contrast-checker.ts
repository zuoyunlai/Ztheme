import { contrastRatio } from "./contrast-check";

/**
 * 编辑器面板用的对比度适配层（**不含颜色数学**）。
 *
 * 历史：这里曾用 culori 自己算亮度，于是同一份配色在「面板」与「门禁/服务端」两条链路上
 * 可能给出不同结论（面板认 hsl/命名色，服务端旧实现不认）。现在所有解析与亮度计算
 * 统一委托给 utils/contrast-check.ts 的唯一实现；本文件只做两件事：
 * 把比值格式化成面板要的字符串，以及比较两批结果是否相同。
 */
export function getContrastRatio(color1: string, color2: string): string {
  const ratio = contrastRatio(color1, color2);
  // 无法判定时返回空串：面板据此显示「N/A」，而不是伪装成 1.00 或 21.00
  if (ratio === null) return "";
  return ratio.toFixed(2);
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
