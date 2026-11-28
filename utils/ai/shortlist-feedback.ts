/**
 * 「参考起点」的轻量反馈（切片 A 的真人信号）。
 *
 * 设计取舍：
 * - **不建表、不写库**：这是低频、弱信号，落库要先解决去重、滥用与隐私三件事，不值得。
 * - **不存 prompt 原文**：只存字符数。反馈的是「候选与需求不匹配」，不是用户的商业想法。
 * - **同一条反馈不重复记**：同 slugs + 同 verdict 再点只更新时间，避免刷量把信号淹没。
 */

export type ShortlistVerdict = "irrelevant" | "relevant";

export type ShortlistFeedbackEntry = {
  at: string;
  verdict: ShortlistVerdict;
  slugs: string[];
};

export const FEEDBACK_STORAGE_KEY = "ztheme:ai-shortlist-feedback";
export const FEEDBACK_CAP = 50;

export function buildFeedbackEntry(input: {
  slugs: string[];
  verdict: ShortlistVerdict;
  now?: Date;
}): ShortlistFeedbackEntry {
  return {
    at: (input.now ?? new Date()).toISOString(),
    verdict: input.verdict,
    slugs: [...new Set(input.slugs.filter(Boolean))].sort(),
  };
}

/** 追加并裁剪；同 slugs + 同 verdict 的记录被替换（只更新 at），不重复占位。 */
export function appendFeedback(
  list: ShortlistFeedbackEntry[],
  entry: ShortlistFeedbackEntry,
  cap = FEEDBACK_CAP
): ShortlistFeedbackEntry[] {
  const key = (e: ShortlistFeedbackEntry) => e.verdict + "|" + e.slugs.join(",");
  const rest = list.filter((e) => key(e) !== key(entry));
  return [...rest, entry].slice(-cap);
}

/** 从任意 localStorage 形态里读出数组；坏数据一律当空，不让历史垃圾崩掉界面。 */
export function parseFeedback(raw: string | null): ShortlistFeedbackEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ShortlistFeedbackEntry =>
        Boolean(e) && typeof e.at === "string" && (e.verdict === "irrelevant" || e.verdict === "relevant") && Array.isArray(e.slugs)
    );
  } catch {
    return [];
  }
}
