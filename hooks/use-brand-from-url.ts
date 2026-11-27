"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useBrandStore } from "@/store/brand-store";
import { useEditorStore } from "@/store/editor-store";
import { resolveActiveBrand } from "@/utils/brand-selection";

/**
 * 「正在编辑的品牌」与 URL / localStorage 的三方同步。
 *
 * 优先级：URL 的 brand 参数 > 这台机器上这个主题上次选的 > 默认集。
 * - URL 优先是为了「发一条链接，对方打开就看到同一个品牌」；
 * - 没有 URL 时回落到本机记忆，解决「不写品牌参数就回不到上次那个品牌」；
 * - 两个都指向已删除的品牌时回落到默认集，不留悬空状态。
 *
 * 水合判断用 zustand persist 的 hasHydrated()，而不是「brands 为空就 return」：
 * 「没有品牌」和「还没水合」在 brands 上都是 undefined，用后者当守卫会让
 * 完全没有品牌的主题把地址栏里的无效品牌参数永远留着（实测就是这个表现）。
 */
export function useBrandFromUrl() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const brands = useEditorStore((state) => state.themeState.styles.brands);
  const themeId = useEditorStore((state) => state.themeState.preset);
  const activeBrand = useBrandStore((state) => state.activeBrand);
  const activeBrandByTheme = useBrandStore((state) => state.activeBrandByTheme);
  const setActiveBrand = useBrandStore((state) => state.setActiveBrand);
  const rememberBrandForTheme = useBrandStore((state) => state.rememberBrandForTheme);

  // 持久化是否已经就绪：就绪前不认 URL、也不改 URL，就绪后才按三方优先级收敛。
  // zustand 5.1 起，SSR（没有 localStorage）创建出来的 store 上不挂载 persist API，
  // 而 useBrandFromUrl 会在服务端渲染时执行，所以这里必须当作可选能力访问。
  const [hydrated, setHydrated] = useState(
    () => useEditorStore.persist?.hasHydrated() ?? false
  );
  useEffect(() => {
    const persistApi = useEditorStore.persist;
    if (!persistApi) return;
    if (persistApi.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return persistApi.onFinishHydration(() => setHydrated(true));
  }, []);

  const brandMap = brands ?? {};

  // 决定当前该编辑哪个品牌
  useEffect(() => {
    if (!hydrated) return;
    const resolved = resolveActiveBrand({
      urlBrand: searchParams.get("brand"),
      persistedBrand: themeId ? activeBrandByTheme[themeId] : null,
      brands: brandMap,
    });
    if (resolved.brand !== activeBrand) setActiveBrand(resolved.brand);
  }, [hydrated, searchParams, brandMap, activeBrand, setActiveBrand, themeId, activeBrandByTheme]);

  // 记住「这个主题选了哪个品牌」，下次不带品牌参数也能回到这里
  useEffect(() => {
    if (!hydrated || !themeId) return;
    if (resolveActiveBrand({ urlBrand: null, persistedBrand: activeBrand, brands: brandMap }).brand !== activeBrand) {
      return; // 指向已删除的品牌时不写记忆
    }
    if ((activeBrandByTheme[themeId] ?? null) === activeBrand) return;
    rememberBrandForTheme(themeId, activeBrand);
  }, [hydrated, activeBrand, brandMap, themeId, activeBrandByTheme, rememberBrandForTheme]);

  // 状态 → URL（URL 里写着不存在的品牌时，这一步顺手把参数删掉）
  useEffect(() => {
    if (!hydrated) return;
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
  }, [hydrated, activeBrand, searchParams, pathname]);
}
