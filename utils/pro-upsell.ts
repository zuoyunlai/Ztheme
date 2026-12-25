/**
 * AI 免费额度用完 / 积分不足时的统一文案。
 *
 * 文件名为历史名（付费墙最初卖专业版）；现在卖的是 AI 积分包，
 * 这里保留导出名是为了不改满站的调用点。文案只说去哪里买，
 * 不承诺积分到账时间，支付是否可用由服务端与定价页按实际配置判定。
 */

/** 额度用完时用。 */
export const PRO_UPSELL_HINT = "免费额度用完后可用积分继续，积分包见定价页。";

/** 更短的提示：对话框、toast 等空间有限的地方。 */
export const PRO_UPSELL_HINT_SHORT = "积分不足，购买见定价页。";

/** 免费额度用完（含次数）。 */
export function quotaExhaustedMessage(limit: number): string {
  return `免费额度已用完（${limit} 次）。${PRO_UPSELL_HINT}`;
}

/** 积分不足（核销被拒时的提示）。 */
export function pointsInsufficientMessage(requiredPoints: number, label: string): string {
  return `积分不足：本次「${label}」需要 ${requiredPoints} 积分，请前往定价页购买积分包。`;
}
