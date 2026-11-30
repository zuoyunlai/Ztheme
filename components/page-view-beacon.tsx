"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

/**
 * 页面浏览埋点。
 *
 * 服务端组件不能直接上报，靠这个零渲染的客户端子组件补一条事件。
 *
 * 三条约束：
 * 1. **不阻塞渲染**：渲染结果恒为 null，上报失败只记日志，不影响页面。
 * 2. **只发一次**：effect 依赖 `event` 与属性的序列化形式，
 *    调用方传字面量对象也不会因为每次 render 新建引用而重复上报。
 * 3. **未初始化时是空操作**：PostHog 只在生产环境且配了 key 时初始化
 *    （见 lib/posthog.ts），本地开发不会产生任何外发请求。
 */
export function PageViewBeacon({
  event,
  properties,
}: {
  event: string;
  properties?: Record<string, unknown>;
}) {
  const propsKey = properties ? JSON.stringify(properties) : "";

  useEffect(() => {
    try {
      posthog.capture(event, propsKey ? JSON.parse(propsKey) : undefined);
    } catch (error) {
      console.error("记录页面浏览失败：", error);
    }
  }, [event, propsKey]);

  return null;
}
