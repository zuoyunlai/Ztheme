import assert from "node:assert/strict";
import test from "node:test";

import {
  CURRENT_THEME_MENTION_ID,
  CURRENT_THEME_MENTION_LABEL,
} from "../utils/ai/current-theme-mention";

test("当前主题提及的 id 与 label 是持久化契约，改名会破坏回读", () => {
  assert.equal(CURRENT_THEME_MENTION_ID, "editor:current-changes");
  assert.equal(CURRENT_THEME_MENTION_LABEL, "当前主题");
  // content 里的 `@<label>` 依赖 label 可被原样匹配：不含 @ 与首尾空白
  assert.equal(CURRENT_THEME_MENTION_LABEL.trim(), CURRENT_THEME_MENTION_LABEL);
  assert.ok(!CURRENT_THEME_MENTION_LABEL.includes("@"));
});

test("变体提示里的当前主题提及必须与 content 中的 @ 引用同名", async () => {
  const { createCurrentThemePrompt } = await import("../utils/ai/ai-prompt");

  const data = createCurrentThemePrompt({ prompt: "改成极简风" });
  assert.equal(data.mentions.length, 1);

  const mention = data.mentions[0]!;
  assert.ok(
    data.content.includes(`@${mention.label}`),
    `content 里应出现 @${mention.label}，实际为：${JSON.stringify(data.content)}`
  );
});

test("变体提示在编辑器里往返一次后仍保留当前主题提及", async () => {
  const {
    createCurrentThemePrompt,
    convertPromptDataToJSONContent,
    convertJSONContentToPromptData,
  } = await import("../utils/ai/ai-prompt");

  const data = createCurrentThemePrompt({ prompt: "改成极简风" });
  const json = convertPromptDataToJSONContent(data);
  const roundTrip = convertJSONContentToPromptData(json);

  assert.deepEqual(
    roundTrip.mentions.map((mention) => mention.id),
    ["editor:current-changes"],
    "编辑并重发后，当前主题的样式数据不应丢失"
  );
});
