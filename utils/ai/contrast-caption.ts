import { PRESET_CHECKS } from "@/utils/preset-rules";
import type { ContrastReport } from "@/utils/contrast-check";

/**
 * 生成结果里「对比度」那一行。
 *
 * 为什么显示对比度而不是「硬约束 N/N 通过」：派生断言（圆角档位 / 字距 / 明暗）
 * 是**从令牌自己推出来的**，再用同一套阈值判它，永远成立——显示 6/6 只会给人
 * 一个假的安心感。对比度是独立测得的：配色变差它真的会红。
 */
export type ContrastCaption = { tone: "ok" | "warn"; text: string };

export function formatContrastCaption(report?: ContrastReport | null): ContrastCaption | null {
  if (!report) return null;
  const fails = report.fails ?? [];
  const warns = report.warns ?? [];
  const unknown = report.unknown ?? [];
  if (!fails.length && !warns.length && !unknown.length) {
    return { tone: "ok", text: "对比度：" + PRESET_CHECKS.pairs.length + " 组配对全部达标" };
  }

  const parts: string[] = [];
  if (fails.length) parts.push(fails.length + " 项建议修");
  if (warns.length) parts.push(warns.length + " 项在边界");
  if (unknown.length) parts.push(unknown.length + " 项无法判定");

  const first = [...fails, ...warns, ...unknown][0];
  return { tone: "warn", text: "对比度：" + parts.join("、") + (first ? "（" + first + "）" : "") };
}
