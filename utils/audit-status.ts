import type { AuditBadgeState } from "./theme-audit";

/** 三态展示单源：审计页摘要与 SVG 徽章共用，避免文案或状态色漂移。 */
export const AUDIT_STATE_COPY: Record<
  AuditBadgeState,
  { label: string; detail: string; text: string; color: string; tone: string }
> = {
  verified: {
    label: "自检通过",
    detail: "对比度、规则、CJK 三项都通过",
    text: "verified",
    color: "#4c1",
    tone: "text-emerald-600 dark:text-emerald-400",
  },
  unverified: {
    label: "无法完全判定",
    detail: "存在无法解析的配对，不计为通过，也不计为失败",
    text: "unverified",
    color: "#dfb317",
    tone: "text-amber-600 dark:text-amber-400",
  },
  failing: {
    label: "存在问题",
    detail: "对比度、规则或 CJK 至少一项未通过",
    text: "failing",
    color: "#e05d44",
    tone: "text-destructive",
  },
};
