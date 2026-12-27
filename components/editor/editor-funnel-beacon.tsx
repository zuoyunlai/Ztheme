"use client";

import posthog from "posthog-js";
import { useEffect } from "react";
import { useEditorStore } from "@/store/editor-store";

/**
 * 编辑器最小漏斗埋点（M0，2026-12-27）。
 *
 * 补两个此前缺失的漏斗起点：
 * - `EDITOR_VIEWED`：进入编辑器时记一次，带 `editorType` 与当前预设 slug（不带令牌值）；
 * - `THEME_EDITED`：本次进入后首次产生编辑历史时记一次（`history` 变长 = 真实改动），
 *   同一次进入只记一次，避免拖动滑块刷事件。
 *
 * 既有事件仍在原处：保存 `CREATE_THEME`、发布 `PUBLISH_THEME`、分享 `SHARE_THEME`、
 * 导出复制 `COPY_CODE` / `COPY_REGISTRY_COMMAND`、审计页 `AUDIT_VIEWED`。
 * 未配置 PostHog（开发环境 / 无 key）时 `posthog.capture` 是空操作，不产生外发请求。
 * 隐私：不发送任何令牌值、主题样式、提示词或用户输入内容。
 */
export function EditorFunnelBeacon() {
  useEffect(() => {
    try {
      posthog.capture("EDITOR_VIEWED", {
        editorType: "theme",
        preset: useEditorStore.getState().themeState.preset ?? null,
      });
    } catch (error) {
      console.error("记录编辑器访问失败：", error);
    }

    let edited = false;
    const initialHistoryLength = useEditorStore.getState().history.length;
    const unsubscribe = useEditorStore.subscribe((state) => {
      if (edited || state.history.length <= initialHistoryLength) return;
      edited = true;
      try {
        posthog.capture("THEME_EDITED", { editorType: "theme" });
      } catch (error) {
        console.error("记录编辑事件失败：", error);
      }
      unsubscribe();
    });

    return () => unsubscribe();
  }, []);

  return null;
}
