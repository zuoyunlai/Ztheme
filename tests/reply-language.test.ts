import assert from "node:assert/strict";
import test from "node:test";

import {
  detectTextLanguage,
  formatReplyLanguageRule,
  pickReplyLanguage,
} from "../utils/ai/reply-language";

test("有明确语言时跟随用户，无视界面语言", () => {
  assert.deepEqual(pickReplyLanguage("把主色改成蓝色", "en"), {
    source: "user",
    language: "zh",
    uiLocale: "en",
  });
  assert.deepEqual(pickReplyLanguage("make it darker", "zh-CN"), {
    source: "user",
    language: "en",
    uiLocale: "zh-CN",
  });
  // 中英混排以中文为准（用户母语更可能按中文读回复）
  assert.deepEqual(pickReplyLanguage("用 Inter 字体，暗一点", "en"), {
    source: "user",
    language: "zh",
    uiLocale: "en",
  });
});

test("@引用、色值、URL、数字、emoji 不算语言，回落界面语言", () => {
  for (const raw of [
    "@[modern-minimal]",
    "@modern-minimal",
    "#3b82f6",
    "https://x.com/a",
    "123 456",
    "🔆🔆",
    "  ",
  ]) {
    assert.equal(detectTextLanguage(raw), "unknown", raw);
    assert.equal(pickReplyLanguage(raw, "zh-CN").source, "ui", raw);
    assert.equal(pickReplyLanguage(raw, "zh-CN").language, "zh", raw);
    assert.equal(pickReplyLanguage(raw, "en").language, "en", raw);
  }
  // 提及标签是中文时同样只是引用，不能把英文句子误判成中文
  assert.equal(detectTextLanguage("@当前主题"), "unknown");
  assert.equal(detectTextLanguage("make @当前主题 darker"), "en");
});

test("规则文本能区分「跟随用户」与「界面兜底」", () => {
  const user = formatReplyLanguageRule(pickReplyLanguage("make it darker", "zh-CN"));
  assert.ok(user.includes("English"), user);
  assert.ok(user.includes("clearly in it"), user);
  const ui = formatReplyLanguageRule(pickReplyLanguage("@modern-minimal", "en"));
  assert.ok(ui.includes("English"), ui);
  assert.ok(ui.includes("UI locale"), ui);
});
