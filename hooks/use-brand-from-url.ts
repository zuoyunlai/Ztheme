"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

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

  // 只把「值」放进 effect 依赖：searchParams / brands 的对象引用在每次渲染都可能变，
  // 依赖它们会让 effect 每帧都跑，一旦和手动切换互相回写就会触发 Maximum update depth。
  const brandMap = useMemo(() => brands ?? {}, [brands]);
  const urlBrand = searchParams.get("brand");
  const persistedBrand = themeId ? (activeBrandByTheme[themeId] ?? null) : null;

  // 决定当前该编辑哪个品牌
  useEffect(() => {
    if (!hydrated) return;
    const next = resolveActiveBrand({
      urlBrand,
      persistedBrand,
      currentBrand: activeBrand,
      brands: brandMap,
    }).brand;
    if (next !== activeBrand) setActiveBrand(next);
  }, [hydrated, urlBrand, persistedBrand, brandMap, activeBrand, setActiveBrand]);

  // 记住「这个主题选了哪个品牌」，下次不带品牌参数也能回到这里
  useEffect(() => {
    if (!hydrated || !themeId) return;
    if (persistedBrand === activeBrand) return;
    if (resolveActiveBrand({ persistedBrand: activeBrand, brands: brandMap }).brand !== activeBrand) {
      return; // 指向已删除的品牌时不写记忆
    }
    rememberBrandForTheme(themeId, activeBrand);
  }, [hydrated, activeBrand, brandMap, persistedBrand, themeId, rememberBrandForTheme]);

  // 状态 → URL（URL 里写着不存在的品牌时，这一步顺手把参数删掉）
  useEffect(() => {
    if (!hydrated) return;
    if ((activeBrand ?? null) === urlBrand) return;
    // 用地址栏的真实 query 而不是 useSearchParams 的快照：后者可能还没跟上
    // history.replaceState 写入的参数，重算一次参数会导致来回写。
    const params = new URLSearchParams(window.location.search);
    if (activeBrand) params.set("brand", activeBrand);
    else params.delete("brand");
    const query = params.toString();
    // 必须用 history.replaceState 而不是 router.replace：
    // App Router 导航会重新渲染服务端组件并把 themePromise 换掉，
    // 编辑器随后用新主题覆盖 store —— 未保存的品牌/颜色编辑会被静默清空。
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", query ? pathname + "?" + query : pathname);
    }
  }, [hydrated, activeBrand, urlBrand, pathname]);
}
