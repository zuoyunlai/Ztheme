import { updateAIUsageTokensForUser } from "@/lib/ai-usage-core";
import { ENHANCE_PROMPT_SYSTEM } from "@/lib/ai/prompts";
import { enhancePromptRequestSchema } from "@/lib/ai/request-schema";
import { baseProviderOptions, getMyProvider } from "@/lib/ai/providers";
import { handleError } from "@/lib/error-response";
import { MAX_CHAT_REQUEST_BYTES } from "@/lib/constants";
import { logError } from "@/lib/shared";
import { AIPromptData } from "@/types/ai";
import { ValidationError } from "@/types/errors";
import { buildUserContentPartsFromPromptData } from "@/utils/ai/message-converter";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { smoothStream, streamText } from "ai";
import { chargeAiRequest, refundAiUsageOnStreamError, startAiRequest } from "@/lib/ai/route-guard";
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

    let body: unknown;
    try {
      body = await readJsonWithLimit(req, MAX_CHAT_REQUEST_BYTES);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        throw new ValidationError("请求体过大，请缩短提示词或移除图片");
      }
      if (error instanceof RequestBodyInvalidJsonError) {
        throw new ValidationError("请求体不是合法 JSON");
      }
      throw error;
    }

    const parsed = enhancePromptRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("润色请求参数无效", parsed.error.format());
    }

    const promptData = parsed.data.promptData as AIPromptData;
    const userContentParts = buildUserContentPartsFromPromptData(promptData);

    const model = getMyProvider().languageModel("prompt-enhancement");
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
      onEnd: async ({ totalUsage }) => {
        try {
          await updateAIUsageTokensForUser(
            userId,
            usage.id,
            totalUsage.inputTokens ?? 0,
            totalUsage.outputTokens ?? 0
          );
        } catch (error) {
          logError(error as Error, { action: "updateAIUsageTokens", route: "/api/enhance-prompt" });
        }
      },
      onError: async ({ error }) => {
        // 与 generate-theme 同口径：流式阶段的错误不会回到外层 catch
        if (
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "ResponseAborted")
        ) {
          return;
        }
        logError(error as Error, { action: "enhance-prompt-stream" });
        await refundAiUsageOnStreamError(userId, usage.id, error);
      },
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
