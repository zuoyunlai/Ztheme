import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * 「正在编辑哪个品牌」是纯 UI 状态，故意不放进 themeState：
 * 放进去会让 undo/redo 跨品牌回跳（切个下拉就把历史打乱），也污染保存与版本快照。
 *
 * 但「上次给这个主题选了哪个品牌」要跨刷新记住，否则每次回来都得重新选一遍。
 * 按主题 id 存，不串味；activeBrand 本身仍是瞬时的，由 URL/记忆决定。
 */
interface BrandStore {
  activeBrand: string | null;
  /** themeId -> brandId */
  activeBrandByTheme: Record<string, string>;
  setActiveBrand: (brandId: string | null) => void;
  rememberBrandForTheme: (themeId: string | null, brandId: string | null) => void;
}

export const useBrandStore = create<BrandStore>()(
  persist(
    (set) => ({
      activeBrand: null,
      activeBrandByTheme: {},
      // 幂等写：值没变就返回原 state，避免 effect 里的重复 set 触发无意义的通知/重渲染
      setActiveBrand: (activeBrand) =>
        set((state) => (state.activeBrand === activeBrand ? state : { activeBrand })),
      rememberBrandForTheme: (themeId, brandId) =>
        set((state) => {
          if (!themeId) return state;
          const current = state.activeBrandByTheme[themeId];
          if (brandId) {
            if (current === brandId) return state;
            return {
              activeBrandByTheme: { ...state.activeBrandByTheme, [themeId]: brandId },
            };
          }
          if (current === undefined) return state;
          const next = { ...state.activeBrandByTheme };
          delete next[themeId];
          return { activeBrandByTheme: next };
        }),
    }),
    {
      name: "brand-storage",
      // 只记住「按主题的选择」，瞬时状态不落盘
      partialize: (state) => ({ activeBrandByTheme: state.activeBrandByTheme }),
    }
  )
);
