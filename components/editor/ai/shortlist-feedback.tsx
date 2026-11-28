"use client";

import { useState } from "react";

import { appendFeedback, buildFeedbackEntry, FEEDBACK_STORAGE_KEY, parseFeedback } from "@/utils/ai/shortlist-feedback";

import { usePostHog } from "posthog-js/react";

/**
 * 「参考起点」旁边的轻量反馈按钮。
 *
 * 只回答一个问题：这次检索出来的候选，与我的需求相关吗。落 localStorage + 一次 analytics 事件，
 * 不写库、不存 prompt 原文——理由见 utils/ai/shortlist-feedback.ts 的注释。
 */
export function ShortlistFeedback({ slugs }: { slugs: string[] }) {
  const posthog = usePostHog();
  const [sent, setSent] = useState(false);

  if (!slugs.length) return null;

  const onClick = () => {
    const entry = buildFeedbackEntry({ slugs, verdict: "irrelevant" });
    try {
      const existing = parseFeedback(window.localStorage.getItem(FEEDBACK_STORAGE_KEY));
      window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(appendFeedback(existing, entry)));
    } catch {
      // 隐私模式 / 配额满：本地存不下不影响主流程
    }
    try {
      posthog?.capture("AI_SHORTLIST_FEEDBACK", { verdict: entry.verdict, slugs: entry.slugs, count: entry.slugs.length });
    } catch {
      // PostHog 未初始化（开发环境不 init）时静默
    }
    setSent(true);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={sent}
      aria-label="标记这组参考起点与需求不相关"
      className="text-muted-foreground/70 hover:text-foreground px-0.5 text-xs underline underline-offset-2 transition-colors disabled:no-underline disabled:opacity-60"
    >
      {sent ? "已记录，谢谢" : "这几套不相关？"}
    </button>
  );
}
