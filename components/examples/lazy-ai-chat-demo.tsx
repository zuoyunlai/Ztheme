"use client";

import dynamic from "next/dynamic";

/**
 * 全站唯一的 AI 聊天演示懒加载入口。
 *
 * tiptap/streamdown 只有弹窗或首页演示真正渲染时才需要。集中成一个 dynamic()
 * 调用，避免同一模块被多处 dynamic 引用时 dev 生成互相不一致的 chunk。
 */
export const LazyAIChatDemo = dynamic(
  () => import("./ai-chat-demo").then((mod) => mod.AIChatDemo),
  {
    ssr: false,
    loading: () => <div className="size-full animate-pulse rounded-lg bg-muted/40" />,
  }
);
