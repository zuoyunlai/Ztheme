import assert from "node:assert/strict";
import { test } from "node:test";

import type { ChatMessage, MentionReference } from "../types/ai";
import {
  buildUserContentPartsFromPromptData,
  convertMessagesToModelMessages,
} from "../utils/ai/message-converter";

const mention = (id: string, label: string): MentionReference => ({
  id,
  label,
  themeData: { light: { background: "#fff" }, dark: {} },
});

const message = (overrides: Record<string, unknown>) =>
  ({ id: "m1", role: "user", parts: [], ...overrides }) as unknown as ChatMessage;

test("纯文本提示生成单个文本 part，空白内容不产生 part", () => {
  assert.deepEqual(buildUserContentPartsFromPromptData({ content: "改成蓝色", mentions: [] }), [
    { type: "text", text: "改成蓝色" },
  ]);
  assert.deepEqual(buildUserContentPartsFromPromptData({ content: "   ", mentions: [] }), []);
});

test("普通图片 URL 原样作为 image part", () => {
  const parts = buildUserContentPartsFromPromptData({
    content: "",
    mentions: [],
    images: [{ url: "https://example.com/a.png" }],
  });
  assert.deepEqual(parts, [{ type: "image", image: "https://example.com/a.png" }]);
});

test("base64 SVG data URL 解码成文本片段而不是图片", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"></svg>`;
  const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

  const parts = buildUserContentPartsFromPromptData({
    content: "",
    mentions: [],
    images: [{ url }],
  });

  assert.equal(parts.length, 1);
  const part = parts[0] as { type: string; text: string };
  assert.equal(part.type, "text");
  assert.match(part.text, /Here is an SVG image for analysis/);
  assert.ok(part.text.includes(svg));
});

test("URL 编码的 SVG data URL 同样解码成文本", () => {
  const svg = `<svg data-x="1"></svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  const parts = buildUserContentPartsFromPromptData({
    content: "",
    mentions: [],
    images: [{ url }],
  });

  const part = parts[0] as { type: string; text: string };
  assert.equal(part.type, "text");
  assert.ok(part.text.includes(svg));
});

test("坏掉的 SVG data URL 回退为 image part", () => {
  const url = "data:image/svg+xml;base64";
  const parts = buildUserContentPartsFromPromptData({
    content: "",
    mentions: [],
    images: [{ url }],
  });
  assert.deepEqual(parts, [{ type: "image", image: url }]);
});

test("提及按 id 去重，只有首条进入提示", () => {
  const parts = buildUserContentPartsFromPromptData({
    content: "hi",
    mentions: [mention("editor:current-changes", "当前主题"), mention("editor:current-changes", "改名后")],
  });

  assert.equal(parts.length, 2);
  const mentionPart = parts[1] as { type: string; text: string };
  assert.ok(mentionPart.text.startsWith("@当前主题 ="));
  assert.ok(!mentionPart.text.includes("改名后"));
});

test("用户消息优先用 promptData 重建内容，忽略 parts 文本", async () => {
  const modelMessages = await convertMessagesToModelMessages([
    message({
      parts: [{ type: "text", text: "ignored" }],
      metadata: { promptData: { content: "hi", mentions: [] } },
    }),
  ]);

  assert.deepEqual(modelMessages, [{ role: "user", content: [{ type: "text", text: "hi" }] }]);
});

test("助手消息拼接文本 part，并带上主题样式 JSON", async () => {
  const themeStyles = { light: { background: "#fff" }, dark: {} };
  const modelMessages = await convertMessagesToModelMessages([
    message({
      role: "assistant",
      parts: [
        { type: "text", text: "a" },
        { type: "text", text: "b" },
      ],
      metadata: { themeStyles },
    }),
  ]);

  assert.deepEqual(modelMessages, [
    {
      role: "assistant",
      content: [
        { type: "text", text: "ab" },
        { type: "text", text: JSON.stringify(themeStyles) },
      ],
    },
  ]);
});

test("没有 promptData 的用户消息被跳过；空助手消息保留空文本 part", async () => {
  assert.deepEqual(await convertMessagesToModelMessages([message({})]), []);
  assert.deepEqual(await convertMessagesToModelMessages([message({ role: "assistant" })]), [
    { role: "assistant", content: [{ type: "text", text: "" }] },
  ]);
});
