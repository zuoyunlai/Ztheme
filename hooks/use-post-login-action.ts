import { useEffect, useRef } from "react";

import { createHandlerRegistry } from "@/utils/post-login-handlers";

// Old PostLoginAction type commented out for reference
// export type PostLoginAction =
//   | "SAVE_THEME"
//   | "AI_GENERATE_FROM_DIALOG"
//   | "AI_GENERATE_FROM_CHAT"
//   | "SAVE_THEME_FOR_SHARE"
//   | null;

export type PostLoginActionType =
  | "SAVE_THEME"
  | "AI_GENERATE_FROM_PAGE"
  | "AI_GENERATE_FROM_CHAT"
  | "AI_GENERATE_FROM_CHAT_SUGGESTION"
  | "AI_GENERATE_EDIT"
  | "AI_GENERATE_RETRY"
  | "SAVE_THEME_FOR_SHARE"
  | "SAVE_THEME_FOR_V0"
  | "CHECKOUT"
  | "LIKE_THEME";

// 登录后动作的 payload 由各动作自行约定（promptData、messageIndex、communityThemeId 等），
// 注册表无法用单一结构表达。这里只保留这一处放宽，读取方按动作自行收窄。
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PostLoginActionData = any;

export interface PostLoginActionPayload<T = PostLoginActionData> {
  type: PostLoginActionType;
  data?: T;
}

export type StoredPostLoginAction = PostLoginActionPayload | null;

type PostLoginHandler<T = PostLoginActionData> = (data?: T) => void | Promise<void>;

const handlers = createHandlerRegistry<PostLoginActionType>();
const readyActions = new Set<PostLoginActionType>();
let pendingAction: StoredPostLoginAction = null;

export function usePostLoginAction<T = PostLoginActionData>(
  actionType: PostLoginActionType,
  handler: PostLoginHandler<T>
) {
  // handler 通常是内联箭头函数：用 ref 保持最新实现，注册表里放稳定包装，
  // 避免每次 render 都注销/重注册，pending 动作的微任务也不会踩到空窗。
  const handlerRef = useRef<(data?: unknown) => void | Promise<void>>(
    handler as unknown as (data?: unknown) => void | Promise<void>
  );
  handlerRef.current = handler as unknown as (data?: unknown) => void | Promise<void>;

  useEffect(() => {
    if (!actionType) return;

    const stableHandler = (data?: unknown) => handlerRef.current(data);
    handlers.add(actionType, stableHandler);
    readyActions.add(actionType);

    // If there's a pending action that matches this one, execute it.
    // 延迟到微任务：同一批 effect 里的其他卡片还没注册，立即执行会漏掉它们的 handler。
    if (pendingAction && pendingAction.type === actionType) {
      queueMicrotask(() => {
        if (!pendingAction || pendingAction.type !== actionType) return;
        const action = pendingAction;
        pendingAction = null;
        void executePostLoginActionInternal(action);
      });
    }

    return () => {
      // 只移除自己的 handler；同动作的其他组件可能还活着
      handlers.remove(actionType, stableHandler);
      if (!handlers.has(actionType)) {
        readyActions.delete(actionType);
      }
    };
  }, [actionType]);
}

// Internal function to actually execute handlers
async function executePostLoginActionInternal(actionPayload: StoredPostLoginAction) {
  if (!actionPayload) return;

  const actionType = actionPayload.type;
  const actionData = actionPayload.data;

  // 同动作的所有 handler 都执行；各自按 payload 过滤自己关心的那一条
  for (const handler of handlers.get(actionType)) {
    await handler(actionData);
  }
}

// This function should be called when a user successfully logs in
export async function executePostLoginAction(actionPayload: StoredPostLoginAction) {
  if (!actionPayload) return;

  const actionType = actionPayload.type;

  // If handlers for this action type are ready, execute immediately
  if (readyActions.has(actionType)) {
    await executePostLoginActionInternal(actionPayload);
  } else {
    // Otherwise, set as pending to be executed when handlers are registered
    pendingAction = actionPayload;
  }
}
