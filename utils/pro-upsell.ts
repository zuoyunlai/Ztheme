/**
 * 升级专业版的统一文案。
 *
 * 为什么要集中：同一件事（额度用完 / 主题数用满）过去有 4 种说法，
 * 其中 3 种还停留在「专业版尚未开放」的年代——可定价页早就能支付宝买了，
 * 用户看完横幅却以为买不了，转化直接断掉。
 *
 * 这里的文案只说**能做什么**，不承诺上线时间；支付是否可用由部署环境决定，
 * 定价页会自己按支付配置切换。
 */

/** 短提示：额度或上限用完时用。 */
export const PRO_UPSELL_HINT = "升级专业版可继续使用，权益与购买方式见定价页。";

/** 更短的提示：对话框、toast 等空间有限的地方。 */
export const PRO_UPSELL_HINT_SHORT = "升级专业版可继续使用，见定价页。";

/** 额度用完（含次数）。 */
export function quotaExhaustedMessage(limit: number): string {
  return `免费额度已用完（${limit} 次）。${PRO_UPSELL_HINT}`;
}

/** 主题数量上限用满。 */
export function themeLimitMessage(limit: number): string {
  return `已达免费版主题数量上限（${limit} 套）。${PRO_UPSELL_HINT}`;
}
