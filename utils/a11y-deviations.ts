/**
 * 存量偏离台账（白名单）。
 *
 * 为什么需要：契约扩宽后，某些主题可能确实要保品牌色、又改不动字色。这类偏离
 * **不能静默放行**，也不能一律判死——要有人写清「为什么接受、什么时候重评」。
 *
 * 三条硬规则（与审计工具 audit_retire 同一原则）：
 *   1. 白名单：只有文件里点名的「主题 + 配对 + 模式」才被接受，其余一律算真失败；
 *   2. 每条必须有 `reason` 与 `reviewBy`，过期即按失败计，强制重评；
 *   3. 只作用于「主题层」的 verified 合成，不改门禁的原始计数。
 *
 * 默认空文件。2026-12-04 时 42 套预设已全部达标，这条路径是逃生门，不是常态。
 */
import deviationsJson from "@/data/a11y-deviations.json";

import type { ContrastItem } from "./contrast-check";

export type DeviationEntry = {
  /** 形如 "destructive-foreground/destructive" */
  pair: string;
  /** 只支持默认集；品牌集不允许豁免（scope 形如 brand:x light，不匹配任何条目） */
  mode: "light" | "dark";
  /** 记录当时的实测比值，供复核时对比 */
  measured?: number;
  /** 为什么接受；空理由不接受 */
  reason: string;
};

export type ThemeDeviation = {
  since?: string;
  /** YYYY-MM-DD；过了这天就不再豁免 */
  reviewBy: string;
  items: DeviationEntry[];
};

export type DeviationLedger = {
  contractVersion?: number;
  themes: Record<string, ThemeDeviation>;
};

export const DEVIATIONS = deviationsJson as DeviationLedger;

export type DeviationBadge = "accepted" | "expired";

export type DeviationOutcome = {
  /** 扣掉被有效豁免的失败，剩下的才是真失败 */
  effectiveFails: string[];
  /** 被有效豁免的失败（供页面展示，不参与 ok 判定） */
  accepted: string[];
  /** 命中台账但已过期的失败（仍算失败） */
  expired: string[];
  /** 逐条明细上的标记，供审计表格渲染徽章 */
  badges: Map<ContrastItem, DeviationBadge>;
};

/**
 * 与 evaluateSets 的桶字符串保持同一格式。
 *
 * 为什么不能自己另起一套：/r/check 返回的是桶字符串，verifyTheme 的 fails
 * 必须逐字可比（tests/cross-verified.test.ts 就钉着这条），否则同一个 fixture
 * 在站点与工具链上会显示成两句话。
 */
const labelOf = (item: ContrastItem): string => {
  const ratio = item.ratio === null ? "?" : item.ratio.toFixed(2);
  const base = `${item.scope} ${item.fg}/${item.bg}=${ratio}`;
  if (item.tier === "text" && item.min >= 4.5) return `${base} < ${item.min}（正文级）`;
  return `${base} < ${item.boundary}`;
};

const isExpired = (entry: ThemeDeviation, now: Date): boolean => {
  const due = Date.parse(entry.reviewBy + "T00:00:00Z");
  if (Number.isNaN(due)) return true; // 写不出日期就当过期，宁可红
  return now.getTime() > due;
};

/**
 * 把台账套到一次对比度明细上。
 *
 * 只处理 outcome === "fail" 的条目；warn / unknown 不参与豁免（unknown 本来就不算通过）。
 */
export function applyDeviations(
  slug: string,
  items: ContrastItem[],
  ledger: DeviationLedger = DEVIATIONS,
  now: Date = new Date()
): DeviationOutcome {
  const theme = ledger.themes?.[slug];
  const badges = new Map<ContrastItem, DeviationBadge>();
  const accepted: string[] = [];
  const expired: string[] = [];
  const effectiveFails: string[] = [];

  const entryFor = (item: ContrastItem): DeviationEntry | undefined => {
    if (!theme?.items?.length) return undefined;
    if (item.scope !== "light" && item.scope !== "dark") return undefined; // 品牌集不豁免
    return theme.items.find(
      (entry) =>
        entry.pair === item.fg + "/" + item.bg &&
        entry.mode === item.scope &&
        // 空理由不被接受：没有理由的记档等于永久静音真问题
        typeof entry.reason === "string" &&
        entry.reason.trim().length > 0
    );
  };

  for (const item of items) {
    if (item.outcome !== "fail") continue;
    const entry = entryFor(item);
    if (!entry) {
      effectiveFails.push(labelOf(item));
      continue;
    }
    if (isExpired(theme!, now)) {
      expired.push(labelOf(item) + "（台账 " + theme!.reviewBy + " 已过期：" + entry.reason + "）");
      badges.set(item, "expired");
      effectiveFails.push(labelOf(item));
      continue;
    }
    accepted.push(labelOf(item) + "（" + entry.reason + "，复评 " + theme!.reviewBy + "）");
    badges.set(item, "accepted");
  }

  return { effectiveFails, accepted, expired, badges };
}
