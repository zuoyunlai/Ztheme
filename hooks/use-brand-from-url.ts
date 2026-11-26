"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { useBrandStore } from "@/store/brand-store";
import { useEditorStore } from "@/store/editor-store";

/**
 * ?brand= 与「正在编辑的品牌」双向同步。
 *
 * 目的：品牌选择成为可分享状态（发一条链接就能让别人打开到同一品牌），
 * 同时保证 URL 里写着不存在的品牌时能自动回落，不留悬空状态。
 */
export function useBrandFromUrl() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const brands = useEditorStore((state) => state.themeState.styles.brands);
  const activeBrand = useBrandStore((state) => state.activeBrand);
  const setActiveBrand = useBrandStore((state) => state.setActiveBrand);

  // URL → 状态：品牌被删或 URL 写错时回落默认集
  useEffect(() => {
    // 持久化还没水合时 brands 是 undefined：此时既不能认 URL，也不能清 URL
    if (!brands) return;
    const urlBrand = searchParams.get("brand");
    if (urlBrand && brands?.[urlBrand]) {
      if (activeBrand !== urlBrand) setActiveBrand(urlBrand);
      return;
    }
    if (activeBrand && !brands?.[activeBrand]) setActiveBrand(null);
  }, [searchParams, brands, activeBrand, setActiveBrand]);

  // 状态 → URL
  useEffect(() => {
    if (!brands) return;
    const current = searchParams.get("brand");
    if ((activeBrand ?? null) === current) return;
    const params = new URLSearchParams(searchParams.toString());
    if (activeBrand) params.set("brand", activeBrand);
    else params.delete("brand");
    const query = params.toString();
    // 必须用 history.replaceState 而不是 router.replace：
    // App Router 导航会重新渲染服务端组件并把 themePromise 换掉，
    // 编辑器随后用新主题覆盖 store —— 未保存的品牌/颜色编辑会被静默清空。
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", query ? pathname + "?" + query : pathname);
    }
  }, [activeBrand, searchParams, pathname, brands]);
}
