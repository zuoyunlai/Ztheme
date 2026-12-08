import assert from "node:assert/strict";
import { test } from "node:test";

import type { MentionReference } from "../types/ai";
import {
  buildMentionStringForAPI,
  buildPromptForAPI,
  convertJSONContentToPromptData,
  convertPromptDataToJSONContent,
  dedupeMentionReferences,
  extractTextContentAndMentions,
  getTextContent,
  isEmptyPromptData,
  mentionsCurrentTheme,
  createPromptDataFromMentions,
} from "../utils/ai/ai-prompt";
import {
  CURRENT_THEME_MENTION_ID,
  CURRENT_THEME_MENTION_LABEL,
} from "../utils/ai/current-theme-mention";

const mention = (id: string, label: string): MentionReference => ({
  id,
  label,
  themeData: { light: { background: "#fff" }, dark: {} },
});

test("提及序列化为「@label = 主题 JSON」一行", () => {
  const m = mention("preset-a", "甲");
  assert.equal(buildMentionStringForAPI(m), `@甲 = \n  ${JSON.stringify(m.themeData)}`);
});

test("buildPromptForAPI 在正文后逐行附加提及", () => {
  const first = mention("a", "甲");
  const second = mention("b", "乙");
  assert.equal(
    buildPromptForAPI({ content: "hi", mentions: [first, second] }),
    `hi\n\n${buildMentionStringForAPI(first)}\n${buildMentionStringForAPI(second)}`
  );
});

test("提及去重按 id 保留首次出现，顺序不变", () => {
  const deduped = dedupeMentionReferences([
    mention("a", "甲"),
    mention("b", "乙"),
    mention("a", "甲的另一个名字"),
  ]);

  assert.deepEqual(
    deduped.map((item) => item.id),
    ["a", "b"]
  );
  assert.equal(deduped[0]?.label, "甲");
});

test("getTextContent 对空提示返回空串", () => {
  assert.equal(getTextContent(null), "");
  assert.equal(getTextContent({ content: "hi", mentions: [] }), "hi");
});

test("isEmptyPromptData 同时要求正文为空与图片清单为空", () => {
  assert.equal(isEmptyPromptData(), false);
  assert.equal(isEmptyPromptData(undefined, []), true);
  assert.equal(isEmptyPromptData({ content: "  ", mentions: [] }, []), true);
  assert.equal(isEmptyPromptData({ content: "x", mentions: [] }, []), false);
  assert.equal(isEmptyPromptData(undefined, [{ url: "https://example.com/a.png" }]), false);
});

test("从 Tiptap JSON 提取文本、换行与当前主题提及", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "改成 " },
          {
            type: "mention",
            attrs: { id: CURRENT_THEME_MENTION_ID, label: CURRENT_THEME_MENTION_LABEL },
          },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "极简" },
          { type: "hardBreak" },
          { type: "text", text: "风" },
        ],
      },
    ],
  };

  const { content, mentions } = extractTextContentAndMentions(doc);

  assert.equal(content, `改成 @${CURRENT_THEME_MENTION_LABEL}\n极简\n风`);
  assert.equal(mentions.length, 1);
  assert.equal(mentions[0]?.id, CURRENT_THEME_MENTION_ID);
  assert.equal(mentions[0]?.label, CURRENT_THEME_MENTION_LABEL);
  assert.ok(mentions[0]?.themeData.light);
});

test("无提及的多行内容转成 hardBreak 节点，空内容保留空文本节点", () => {
  const multiline = convertPromptDataToJSONContent({ content: "a\nb", mentions: [] });
  assert.deepEqual(multiline.content?.[0]?.content, [
    { type: "text", text: "a" },
    { type: "hardBreak" },
    { type: "text", text: "b" },
  ]);

  const empty = convertPromptDataToJSONContent({ content: "", mentions: [] });
  assert.deepEqual(empty.content?.[0]?.content, [{ type: "text", text: "" }]);
});

test("含提及的内容转成 mention 节点，往返后正文与提及不丢", () => {
  const content = `@${CURRENT_THEME_MENTION_LABEL} 改一下`;
  const json = convertPromptDataToJSONContent({
    content,
    mentions: [mention(CURRENT_THEME_MENTION_ID, CURRENT_THEME_MENTION_LABEL)],
  });

  const paragraph = json.content?.[0]?.content ?? [];
  assert.equal(paragraph[0]?.type, "mention");
  assert.deepEqual(paragraph[0]?.attrs, {
    id: CURRENT_THEME_MENTION_ID,
    label: CURRENT_THEME_MENTION_LABEL,
  });

  const roundTrip = convertJSONContentToPromptData(json);
  assert.equal(roundTrip.content, content);
  assert.deepEqual(
    roundTrip.mentions.map((item) => item.id),
    [CURRENT_THEME_MENTION_ID]
  );
});

test("mentionsCurrentTheme 只认当前主题提及", () => {
  assert.equal(
    mentionsCurrentTheme({
      content: "",
      mentions: [mention(CURRENT_THEME_MENTION_ID, CURRENT_THEME_MENTION_LABEL)],
    }),
    true
  );
  assert.equal(mentionsCurrentTheme({ content: "", mentions: [mention("preset-a", "甲")] }), false);
});

test("按 id 构造提及：当前主题直接取编辑器状态，未知预设报错", () => {
  const data = createPromptDataFromMentions("hi", [CURRENT_THEME_MENTION_ID]);
  assert.equal(data.content, "hi");
  assert.equal(data.mentions[0]?.label, CURRENT_THEME_MENTION_LABEL);

  assert.throws(
    () => createPromptDataFromMentions("hi", ["definitely-missing-preset-xyz"]),
    /Theme preset not found/
  );
});
