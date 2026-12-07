import assert from "node:assert/strict";
import test from "node:test";

import { messagesHaveImage, visionGuardError } from "@/lib/ai/vision-guard";
import type { ChatMessage } from "@/types/ai";

const message = (parts: unknown[]) => ({ id: "m1", role: "user", parts }) as unknown as ChatMessage;

test("识别图片 part：file(image/*) 与 legacy image 都算", () => {
  assert.equal(messagesHaveImage([message([{ type: "text", text: "hi" }])]), false);
  assert.equal(
    messagesHaveImage([message([{ type: "file", mediaType: "image/png", url: "data:..." }])]),
    true
  );
  assert.equal(messagesHaveImage([message([{ type: "image", image: "data:..." }])]), true);
  assert.equal(
    messagesHaveImage([message([{ type: "file", mediaType: "application/pdf" }])]),
    false,
    "非图片文件不算多模态输入"
  );
});

test("空输入与畸形 part 不抛错", () => {
  assert.equal(messagesHaveImage(undefined), false);
  assert.equal(messagesHaveImage(null), false);
  assert.equal(messagesHaveImage([]), false);
  assert.equal(
    messagesHaveImage([{ id: "x", role: "user" } as unknown as ChatMessage]),
    false
  );
});

test("metadata.promptData.images 也算图片输入（编辑器不走 file part）", () => {
  const withImages = {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "按这张图做主题" }],
    metadata: { promptData: { content: "", mentions: [], images: [{ url: "data:image/png;base64,AA" }] } },
  } as unknown as ChatMessage;
  assert.equal(messagesHaveImage([withImages]), true);

  const emptyImages = {
    ...withImages,
    metadata: { promptData: { content: "", mentions: [], images: [] } },
  } as unknown as ChatMessage;
  assert.equal(messagesHaveImage([emptyImages]), false);
});

test("无图时不拦截（纯文本生成不要求 vision）", () => {
  assert.equal(
    visionGuardError({ hasImage: false, provider: "custom", visionExplicit: false }),
    null
  );
});

test("有图且有显式 vision 模型时放行", () => {
  assert.equal(
    visionGuardError({ hasImage: true, provider: "qwen", visionExplicit: true }),
    null
  );
});

test("有图但无显式 vision 模型：拒绝，并给出可操作提示", () => {
  const error = visionGuardError({ hasImage: true, provider: "custom", visionExplicit: false });
  assert.ok(error);
  assert.match(error, /custom/);
  assert.match(error, /AI_VISION_MODEL/);
  assert.match(error, /拒绝|已拒绝/);
});
