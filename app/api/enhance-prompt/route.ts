import { ENHANCE_PROMPT_SYSTEM } from "@/lib/ai/prompts";
import { enhancePromptRequestSchema } from "@/lib/ai/request-schema";
import { baseProviderOptions, myProvider } from "@/lib/ai/providers";
import { handleError } from "@/lib/error-response";
import { MAX_CHAT_REQUEST_BYTES } from "@/lib/constants";
import { AIPromptData } from "@/types/ai";
import { ValidationError } from "@/types/errors";
import { buildUserContentPartsFromPromptData } from "@/utils/ai/message-converter";
import { readJsonBody } from "@/lib/read-json-with-limit";
import { smoothStream, streamText } from "ai";
import {
  chargeAiRequest,
  createAiStreamCallbacks,
  refundAiUsageOnStreamError,
  startAiRequest,
} from "@/lib/ai/route-guard";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  let charged: { userId: string; usageId: string } | null = null;
  try {
    // R-06：统一走 AI 入口。润色是轻量高频操作，限额比 generate-theme 宽，
    // 但不能没有——否则这条链路等于把模型 token 免费开放。
    const { userId, subscriptionCheck } = await startAiRequest(req, {
      bucket: "enhance-prompt",
      feature: "enhance-prompt",
      limit: 20,
      ipLimit: 20,
    });

    const body = await readJsonBody(req, MAX_CHAT_REQUEST_BYTES, {
      tooLargeMessage: "请求体过大，请缩短提示词或移除图片",
    });

    const parsed = enhancePromptRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("润色请求参数无效", parsed.error.format());
    }

    const promptData = parsed.data.promptData as AIPromptData;
    const userContentParts = buildUserContentPartsFromPromptData(promptData);

    const model = myProvider.languageModel("prompt-enhancement");
    // 与 generate-theme 同一口径：润色也占免费额度，且在进入生成前原子写入。
    // R-01：服务端失败时把额度原样退回。
    const usage = await chargeAiRequest(
      userId,
      subscriptionCheck.isSubscribed,
      model.modelId,
      "enhance-prompt"
    );
    charged = { userId, usageId: usage.id };

    const result = streamText({
      abortSignal: req.signal,
      maxOutputTokens: 1024,
      instructions: ENHANCE_PROMPT_SYSTEM,
      messages: [
        {
          role: "user",
          content: userContentParts,
        },
      ],
      model,
      providerOptions: baseProviderOptions,
      ...createAiStreamCallbacks({
        userId,
        usageId: usage.id,
        action: "enhance-prompt",
        route: "/api/enhance-prompt",
      }),
      experimental_transform: smoothStream({
        delayInMs: 10,
        chunking: "word",
      }),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    if (charged) await refundAiUsageOnStreamError(charged.userId, charged.usageId, error);
    return handleError(error, { route: "/api/enhance-prompt" });
  }
}
