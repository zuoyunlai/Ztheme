import { useState, useEffect, useMemo, useRef } from "react";
import { areContrastResultsEqual, getContrastRatio } from "../utils/contrast-checker";
import { debounce } from "../utils/debounce";

type ColorPair = {
  id: string;
  foreground: string;
  background: string;
};

type ContrastResult = {
  id: string;
  /** WCAG 对比度；无法判定时是 NaN（面板显示「N/A」，不当成通过） */
  contrastRatio: number;
};

/**
 * Hook that calculates the contrast ratio between foreground and background colors for a list of pairs.
 * @param colorPairs - An array of color pairs, each with an id, foreground color, and background color.
 * @returns An array of objects, each containing the id and calculated contrast ratio for a pair.
 */
export function useContrastChecker(colorPairs: ColorPair[]) {
  const [contrastResults, setContrastResults] = useState<ContrastResult[]>([]);

  // 组件每次 render 都会新建 pairs 数组；用内容签名而不是数组身份决定是否重算，
  // 否则 setContrastResults(新数组) → render → effect 重排，形成 750ms 自激循环。
  const pairsRef = useRef(colorPairs);
  pairsRef.current = colorPairs;
  const pairsSignature = colorPairs
    .map((pair) => `${pair.id}:${pair.foreground}:${pair.background}`)
    .join("|");

  const debouncedCalculation = useMemo(
    () =>
      debounce((pairs: ColorPair[]) => {
        if (!pairs.length) {
          setContrastResults((prev) => (prev.length ? [] : prev));
          return;
        }

        try {
          const results = pairs.map((pair) => {
            // 空串 = 无法判定（color-mix / 半透明 / 缺值）：转成 NaN，
            // 面板据此显示「N/A」而不是把它当成「通过」
            const raw = getContrastRatio(pair.foreground, pair.background);
            return {
              id: pair.id,
              contrastRatio: raw === "" ? Number.NaN : parseFloat(raw),
            };
          });

          setContrastResults((prev) =>
            areContrastResultsEqual(prev, results) ? prev : results
          );
        } catch (error) {
          console.error("对比度计算出错：", error);
          setContrastResults((prev) => (prev.length ? [] : prev));
        }
      }, 750),
    []
  );

  useEffect(() => {
    debouncedCalculation(pairsRef.current);
    return () => debouncedCalculation.cancel();
  }, [pairsSignature, debouncedCalculation]);

  return contrastResults;
}
