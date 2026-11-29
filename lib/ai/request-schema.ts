import { z } from "zod";

import { MAX_IMAGE_FILES, MAX_IMAGE_FILE_SIZE } from "@/lib/constants";

/**
 * AI 路由的服务端请求契约。
 *
 * 之前 routes 直接 `as` 后使用：缺字段会在 message-converter 里抛 TypeError 变 500，
 * 超长/超量请求只扣一次额度却能放大模型成本。这里限制形状与规模，
 * 解析失败统一映射为 400。
 */

const MAX_TEXT_CHARS = 20_000;
const MAX_PROMPT_CHARS = 20_000;
const MAX_MESSAGES = 100;
const MAX_PARTS_PER_MESSAGE = 100;
const MAX_MENTIONS = 20;
const MAX_IMAGE_URL_CHARS = MAX_IMAGE_FILE_SIZE * 2 + 100;

const tokenSetSchema = z.record(z.string(), z.string());

const mentionSchema = z.object({
  id: z.string().max(200),
  label: z.string().max(200),
  themeData: z.object({
    light: tokenSetSchema,
    dark: tokenSetSchema,
  }),
});

const promptImageSchema = z.object({
  url: z.string().min(1).max(MAX_IMAGE_URL_CHARS),
});

export const promptDataSchema = z.object({
  content: z.string().max(MAX_PROMPT_CHARS),
  mentions: z.array(mentionSchema).max(MAX_MENTIONS),
  images: z.array(promptImageSchema).max(MAX_IMAGE_FILES).optional(),
});

const messagePartSchema = z
  .object({
    type: z.string().min(1).max(50),
    text: z.string().max(MAX_TEXT_CHARS).optional(),
  })
  .passthrough();

const chatMessageSchema = z
  .object({
    id: z.string().min(1).max(200),
    role: z.enum(["user", "assistant", "system"]),
    parts: z.array(messagePartSchema).max(MAX_PARTS_PER_MESSAGE),
    metadata: z
      .object({
        promptData: promptDataSchema.optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const generateThemeRequestSchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(MAX_MESSAGES),
});

export const enhancePromptRequestSchema = z.object({
  promptData: promptDataSchema,
});

export type GenerateThemeRequest = z.infer<typeof generateThemeRequestSchema>;
export type EnhancePromptRequest = z.infer<typeof enhancePromptRequestSchema>;
