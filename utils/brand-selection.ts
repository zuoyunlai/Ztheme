/**
 * 选哪个品牌来编辑，优先级：URL > 这台机器上次选的 > 默认集。
 *
 * 为什么要抽出来：URL 是「分享给别人时他打开就该看到这个品牌」，
 * localStorage 是「我自己回来接着改上次那个品牌」，两者冲突时 URL 必须赢
 * （否则一条链接发出去，收件人看到的是他自己的上次选择）。
 * 两边都指向不存在的品牌时回落到默认集，不留悬空状态。
 */
export type BrandSelectionSource = "url" | "persisted" | "current" | "none";

export interface BrandSelectionInput {
  urlBrand?: string | null;
  persistedBrand?: string | null;
  /**
   * 用户当前正在编辑的品牌。它排在 URL/记忆之后，只用于「手动切换后保持选择」：
   * 否则每次切品牌都会先被解析成默认集再靠写 URL 绕回来，等于每轮多一次状态回跳。
   */
  currentBrand?: string | null;
  /** 当前主题的品牌集；undefined 表示持久化还没水合，无法判断 */
  brands?: Record<string, unknown> | null;
}

export interface BrandSelection {
  brand: string | null;
  source: BrandSelectionSource;
}

function hasBrand(brands: Record<string, unknown> | null | undefined, id: string | null | undefined) {
  if (!brands || !id) return false;
  return Object.prototype.hasOwnProperty.call(brands, id);
}

export function resolveActiveBrand(input: BrandSelectionInput): BrandSelection {
  if (hasBrand(input.brands, input.urlBrand)) {
    return { brand: input.urlBrand as string, source: "url" };
  }
  if (hasBrand(input.brands, input.persistedBrand)) {
    return { brand: input.persistedBrand as string, source: "persisted" };
  }
  if (hasBrand(input.brands, input.currentBrand)) {
    return { brand: input.currentBrand as string, source: "current" };
  }
  return { brand: null, source: "none" };
}

/** 只更新「某个主题上次选的品牌」，null 表示清掉。返回新对象，不改入参。 */
export function setPersistedBrand(
  map: Record<string, string> | undefined,
  themeId: string | null | undefined,
  brand: string | null
): Record<string, string> {
  const next = { ...(map ?? {}) };
  if (!themeId) return next;
  if (brand) next[themeId] = brand;
  else delete next[themeId];
  return next;
}
