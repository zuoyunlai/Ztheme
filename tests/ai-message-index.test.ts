import assert from "node:assert/strict";
import test from "node:test";

import type { ChatMessage } from "../types/ai";
import { filterMessagesToDisplayWithIndex } from "../utils/ai/messages";

test("展示列表保留完整 messages 中的原始下标", () => {
  const messages = [
    { id: "u1", role: "user", parts: [{ type: "text", text: "做一个暖色主题" }] },
    // AI 只返回工具调用的回合：没有文本，展示时会被过滤
    { id: "a1", role: "assistant", parts: [] },
    { id: "a2", role: "assistant", parts: [{ type: "text", text: "已经生成好了" }] },
  ] as unknown as ChatMessage[];

  const visible = filterMessagesToDisplayWithIndex(messages);

  assert.deepEqual(
    visible.map((entry) => entry.index),
    [0, 2]
  );
  assert.deepEqual(
    visible.map((entry) => entry.message.id),
    ["u1", "a2"]
  );
});
