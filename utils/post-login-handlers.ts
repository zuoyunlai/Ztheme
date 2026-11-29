export type PostLoginHandler = (data?: unknown) => void | Promise<void>;

/**
 * 登录后动作注册表。
 *
 * 同一动作可能被多个组件同时注册（社区里每张主题卡都监听 LIKE_THEME），
 * 所以必须是「一个动作对应一组 handler」；用单值 Map 会让后注册的
 * 覆盖先注册的，回调里按 data 过滤的卡片就永远收不到自己的动作。
 */
export function createHandlerRegistry<T extends string>() {
  const handlers = new Map<T, Set<PostLoginHandler>>();

  return {
    add(type: T, handler: PostLoginHandler) {
      let set = handlers.get(type);
      if (!set) {
        set = new Set();
        handlers.set(type, set);
      }
      set.add(handler);
    },

    remove(type: T, handler: PostLoginHandler) {
      const set = handlers.get(type);
      if (!set) return;
      set.delete(handler);
      if (set.size === 0) handlers.delete(type);
    },

    get(type: T): PostLoginHandler[] {
      return [...(handlers.get(type) ?? [])];
    },

    has(type: T): boolean {
      return (handlers.get(type)?.size ?? 0) > 0;
    },
  };
}
