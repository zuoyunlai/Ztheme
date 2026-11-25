"use client";

import { useCallback, useRef, useState } from "react";

/**
 * 中文输入法（IME）安全输入。
 *
 * 为什么需要：受控输入框直接 onChange → 过滤时，用拼音打「简约」（jianyue）会在
 * 组词阶段每敲一个字母触发一次过滤，列表在选词前反复抖动甚至被清空。
 * 这里用 compositionstart/compositionend 区分「组词中」与「已提交」：
 * 组词期间只更新输入框显示值，不推进过滤词。
 */
export function useImeSafeInput(initialValue = "") {
  const [value, setValue] = useState(initialValue);
  const [inputValue, setInputValue] = useState(initialValue);
  const composing = useRef(false);

  const handleChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(event.target.value);
    if (!composing.current) {
      setValue(event.target.value);
    }
  }, []);

  const handleCompositionStart = useCallback(() => {
    composing.current = true;
  }, []);

  const handleCompositionEnd = useCallback(
    (event: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = false;
      const next = (event.target as HTMLInputElement).value;
      setInputValue(next);
      setValue(next);
    },
    []
  );

  const reset = useCallback(() => {
    setInputValue("");
    setValue("");
  }, []);

  return {
    value,
    inputValue,
    handleChange,
    handleCompositionStart,
    handleCompositionEnd,
    reset,
  };
}
