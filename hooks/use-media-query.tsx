"use client";

import { useEffect, useState } from "react";

const useMediaQuery = (query: string) => {
  const [matches, setMatches] = useState<boolean | null>(null);

  useEffect(() => {
    const media = window.matchMedia(query);
    // 初始值同步一次，之后只认 MediaQueryList 的 change：
    // resize 每次触发都 setState 是浪费，且旧版依赖里的 matches 会让 effect 自触发。
    setMatches(media.matches);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);

  return matches;
};

const MOBILE_BREAKPOINT = 768;

export function useIsMobile() {
  const matches = useMediaQuery(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
  // SSR 与首帧的 null 视为非移动端，与旧实现（undefined → false）一致。
  return matches === true;
}

export default useMediaQuery;
