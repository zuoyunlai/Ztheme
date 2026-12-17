"use client";

import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import { useEditorStore } from "../store/editor-store";
import { useBrandStore } from "@/store/brand-store";
import { applyThemeToElement } from "@/utils/apply-theme";
import { composeBrandStyles } from "@/utils/brand-compose";

type Theme = "dark" | "light";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
};

type Coords = { x: number; y: number };

type ThemeProviderState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: (coords?: Coords) => void;
};

const initialState: ThemeProviderState = {
  theme: "light",
  setTheme: () => null,
  toggleTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  const themeState = useEditorStore((state) => state.themeState);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const activeBrand = useBrandStore((state) => state.activeBrand);

  useEffect(() => {
    const root = document.documentElement;
    if (!root) return;

    // 品牌编辑时把「默认集 + 品牌颜色」应用到根节点，预览才真的是所见即所得
    applyThemeToElement(
      { ...themeState, styles: composeBrandStyles(themeState.styles, activeBrand) },
      root
    );
  }, [themeState, activeBrand]);

  const handleThemeChange = useCallback(
    (newMode: Theme) => {
      setThemeState({ ...themeState, currentMode: newMode });
    },
    [themeState, setThemeState]
  );

  const handleThemeToggle = useCallback(
    (coords?: Coords) => {
      const root = document.documentElement;
      const newMode = themeState.currentMode === "light" ? "dark" : "light";

      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!document.startViewTransition || prefersReducedMotion) {
        handleThemeChange(newMode);
        return;
      }

      if (coords) {
        root.style.setProperty("--x", `${(coords.x / window.innerWidth) * 100}%`);
        root.style.setProperty("--y", `${(coords.y / window.innerHeight) * 100}%`);
      }

      document.startViewTransition(() => {
        handleThemeChange(newMode);
      });
    },
    [themeState, handleThemeChange]
  );

  // R-09：context value 用 useMemo 固定。
  // 改动前每次渲染都新建一个对象 → 所有 useTheme() 消费者（10 处）跟着重渲染，
  // 而其中大多数与主题模式无关。
  const value = useMemo<ThemeProviderState>(
    () => ({
      theme: themeState.currentMode,
      setTheme: handleThemeChange,
      toggleTheme: handleThemeToggle,
    }),
    [themeState.currentMode, handleThemeChange, handleThemeToggle]
  );

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return context;
};

/** 点击切换：把点击坐标交给 view transition，让圆形展开从点击处开始。 */
export function useToggleThemeOnClick() {
  const { toggleTheme } = useTheme();
  return useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      toggleTheme({ x: event.clientX, y: event.clientY });
    },
    [toggleTheme]
  );
}
