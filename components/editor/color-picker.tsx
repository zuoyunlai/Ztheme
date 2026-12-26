import { DEBOUNCE_DELAY } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useColorControlFocus } from "@/store/color-control-focus-store";
import { ColorPickerProps } from "@/types";
import { normalizeColorInput } from "@/utils/color-input";
import { toHexColor } from "@/utils/color-converter";
import { debounce } from "@/utils/debounce";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ColorSelectorPopover } from "./color-selector-popover";
import { SectionContext } from "./section-context";

const ColorPicker = ({ color, onChange, label, name }: ColorPickerProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [shouldAnimate, setShouldAnimate] = useState(false);
  const [isInvalid, setIsInvalid] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const animationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const sectionCtx = useContext(SectionContext);
  const { registerColor, unregisterColor, highlightTarget } = useColorControlFocus();

  useEffect(() => {
    if (!name) return;
    registerColor(name, rootRef.current);
    return () => unregisterColor(name);
  }, [name, registerColor, unregisterColor]);

  useEffect(() => {
    if (textInputRef.current) {
      textInputRef.current.value = color;
    }
  }, [color]);

  const debouncedOnChange = useMemo(
    () =>
      debounce((value: string) => {
        onChange(value);
      }, DEBOUNCE_DELAY),
    [onChange]
  );

  // 原生取色器只认 #rrggbb；主题令牌多是 oklch()，直接喂会被浏览器拒绝
  const hexColor = useMemo(() => toHexColor(color), [color]);

  const handleColorChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newColor = e.target.value;
      debouncedOnChange(newColor);
    },
    [debouncedOnChange]
  );

  const handleTextInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const normalized = normalizeColorInput(raw);
      if (!normalized) {
        // 非法值不落库：只标红提示，不动主题
        setIsInvalid(raw.trim().length > 0);
        return;
      }
      setIsInvalid(false);
      debouncedOnChange(normalized);
    },
    [debouncedOnChange]
  );

  useEffect(() => {
    return () => debouncedOnChange.cancel();
  }, [debouncedOnChange]);

  const isHighlighted = name && highlightTarget === name;

  useEffect(() => {
    if (animationTimerRef.current) {
      clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }

    if (isHighlighted) {
      setShouldAnimate(true);
      sectionCtx?.setIsExpanded(true);

      setTimeout(
        () => {
          rootRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        },
        sectionCtx?.isExpanded ? 0 : 100
      );

      animationTimerRef.current = setTimeout(() => {
        setShouldAnimate(false);
        animationTimerRef.current = null;
      }, 1500);
    } else {
      setShouldAnimate(false);
    }

    return () => {
      if (animationTimerRef.current) {
        clearTimeout(animationTimerRef.current);
        animationTimerRef.current = null;
      }
    };
  }, [isHighlighted, sectionCtx]);

  return (
    <div
      ref={rootRef}
      className={cn(
        "group hover:bg-muted/50 -mx-1 flex items-center gap-2.5 rounded-lg px-2 py-0.5 transition-all duration-200",
        shouldAnimate && "bg-muted ring-primary ring-2"
      )}
    >
      <div
        className="relative flex size-7 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border-[length:var(--border-width)] shadow-sm"
        style={{ backgroundColor: color }}
        onClick={() => setIsOpen(!isOpen)}
      >
        <input
          type="color"
          aria-label={`${label} 颜色`}
          id={`color-${label.replace(/\s+/g, "-").toLowerCase()}`}
          value={hexColor}
          onChange={handleColorChange}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      <span className="text-foreground min-w-0 shrink-0 text-[13px] font-medium">{label}</span>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        <input
          ref={textInputRef}
          type="text"
          aria-label={`${label} 色值`}
          defaultValue={color}
          onChange={handleTextInputChange}
          onBlur={() => {
            // 失焦时把非法输入退回当前真实颜色，避免框里留着一个不生效的值
            if (isInvalid && textInputRef.current) textInputRef.current.value = color;
            setIsInvalid(false);
          }}
          aria-invalid={isInvalid}
          className={cn(
            "bg-muted/50 text-muted-foreground focus:text-foreground focus:border-ring h-7 w-full min-w-0 rounded-xs border-[length:var(--border-width)] px-2 text-xs font-mono transition-colors outline-none",
            isInvalid && "border-destructive text-destructive focus:border-destructive"
          )}
          placeholder="十六进制 / rgb() / oklch()"
        />
        <ColorSelectorPopover currentColor={color} onChange={onChange} />
      </div>
    </div>
  );
};

export default ColorPicker;
