import assert from "node:assert/strict";
import test from "node:test";

import {
  enhancePromptRequestSchema,
  generateThemeRequestSchema,
} from "../lib/ai/request-schema";

const validMessage = {
  id: "m1",
  role: "user",
  parts: [{ type: "text", text: "做一个温暖的咖啡品牌主题" }],
  metadata: {
    promptData: {
      content: "做一个温暖的咖啡品牌主题",
      mentions: [],
      images: [],
    },
  },
};

test("合法的生成请求通过校验", () => {
  const result = generateThemeRequestSchema.safeParse({ messages: [validMessage] });
  assert.equal(result.success, true);
});

test("缺少 parts / 非法 role 的生成请求被拒绝", () => {
  assert.equal(
    generateThemeRequestSchema.safeParse({
      messages: [{ ...validMessage, parts: "not-an-array" }],
    }).success,
    false
  );
  assert.equal(
    generateThemeRequestSchema.safeParse({
      messages: [{ ...validMessage, role: "tool" }],
    }).success,
    false
  );
  assert.equal(generateThemeRequestSchema.safeParse({ messages: "nope" }).success, false);
});

test("超量图片与超长文本被拒绝", () => {
  const tooManyImages = {
    ...validMessage,
    metadata: {
      promptData: {
        content: "x",
        mentions: [],
        images: Array.from({ length: 6 }, () => ({ url: "data:image/png;base64,AA" })),
      },
    },
  };
  assert.equal(
    generateThemeRequestSchema.safeParse({ messages: [tooManyImages] }).success,
    false
  );

  const tooLongText = {
    ...validMessage,
    parts: [{ type: "text", text: "x".repeat(20_001) }],
  };
  assert.equal(
    generateThemeRequestSchema.safeParse({ messages: [tooLongText] }).success,
    false
  );
});

test("润色请求必须带合法的 promptData", () => {
  assert.equal(
    enhancePromptRequestSchema.safeParse({
      promptData: { content: "更简洁", mentions: [], images: [] },
    }).success,
    true
  );
  assert.equal(enhancePromptRequestSchema.safeParse({ promptData: {} }).success, false);
  assert.equal(
    enhancePromptRequestSchema.safeParse({
      promptData: { content: "x", mentions: [], images: [{ url: 1 }] },
    }).success,
    false
  );
});
