import type { MyMetadata } from "@/types/ai";

/**
 * 「参考起点」那一行的文本。
 *
 * 抽成纯函数是为了能测：UI 只有在真实生成后才会出现这行，
 * 光靠类型检查证明不了空值 / 多候选 / 缺 label 的行为。
 */
export type BasedOnItem = NonNullable<MyMetadata["basedOn"]>[number];

export function formatBasedOn(items?: BasedOnItem[] | null): string | null {
  const labels = (items ?? []).map((item) => item?.label).filter((label): label is string => Boolean(label && label.trim()));
  if (!labels.length) return null;
  return "参考起点：" + labels.join("、");
}
