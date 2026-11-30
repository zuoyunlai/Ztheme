import type { AuditBadgeState } from "./theme-audit";

/**
 * 三态文案单源：SVG 徽章的 title 与审计页摘要共用。
 * 之前两处各写一套，failing 只提「对比度或规则」，CJK 单独失败时文案会误导。
 */
export const AUDIT_STATE_COPY: Record<AuditBadgeState, { label: string; detail: string }> = {
  verified: { label: "自检通过", detail: "对比度、规则、CJK 三项都通过" },
  unverified: { label: "无法完全判定", detail: "存在无法解析的配对，不计为通过，也不计为失败" },
  failing: { label: "存在问题", detail: "对比度、规则或 CJK 至少一项未通过" },
};
