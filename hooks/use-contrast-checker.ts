import { useState, useEffect, useCallback } from "react";
import { getContrastRatio } from "../utils/contrast-checker";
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

  const debouncedCalculation = useCallback(
    debounce((pairs: ColorPair[]) => {
      if (!pairs.length) {
        setContrastResults([]);
        return;
      }

      try {
        const results = pairs.map((pair) => {
          // 空串 = 无���判定（color-mix / 半透明 / 缺值）：转成 NaN，
          // 面板据此显示「N/A」而不是把它当成「通过」
          const raw = getContrastRatio(pair.foreground, pair.background);
          return {
            id: pair.id,
            contrastRatio: raw === "" ? Number.NaN : parseFloat(raw),
          };
        });

        setContrastResults(results);
      } catch (error) {
        console.error("对比度计算出错：", error);
        setContrastResults([]);
      }
    }, 750),
    []
  );

  useEffect(() => {
    debouncedCalculation(colorPairs);
  }, [colorPairs, debouncedCalculation]);

  return contrastResults;
}
