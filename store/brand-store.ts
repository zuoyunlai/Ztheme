import { create } from "zustand";

/**
 * 「正在编辑哪个品牌」是纯 UI 状态，故意不放进 themeState：
 * 放进去会让 undo/redo 跨品牌回跳（切个下拉就把历史打乱），也污染保存与版本快照。
 */
interface BrandStore {
  activeBrand: string | null;
  setActiveBrand: (brandId: string | null) => void;
}

export const useBrandStore = create<BrandStore>()((set) => ({
  activeBrand: null,
  setActiveBrand: (activeBrand) => set({ activeBrand }),
}));
