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
const MAX_THEME_TOKENS = 200;
const MAX_TOKEN_KEY_CHARS = 64;
const MAX_TOKEN_VALUE_CHARS = 400;

// 只限「有多少、多长」，不枚举键：品牌集/主题令牌未来可能增加，
// 但「上万个小键」只会在 zod 解析和后续序列化里白烧 CPU。
const tokenSetSchema = z
  .record(z.string().max(MAX_TOKEN_KEY_CHARS), z.string().max(MAX_TOKEN_VALUE_CHARS))
  .refine((set) => Object.keys(set).length <= MAX_THEME_TOKENS, {
    message: `主题令牌过多（上限 ${MAX_THEME_TOKENS}）`,
  });

// 展开成一份主题集，供 metadata.themeStyles（对话历史回传）使用。
const themeStylesInputSchema = z
  .object({
    light: tokenSetSchema.optional(),
    dark: tokenSetSchema.optional(),
    brands: z
      .record(
        z.string().max(MAX_TOKEN_KEY_CHARS),
        z.object({
          light: tokenSetSchema.optional(),
          dark: tokenSetSchema.optional(),
        })
      )
      .optional(),
  })
  .passthrough();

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
        // 服务端生成主题时会把它写进消息 metadata；下一轮客户端原样带回。
        // 原先走 passthrough，等于对回传主题不做任何规模限制。
        themeStyles: themeStylesInputSchema.optional(),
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
