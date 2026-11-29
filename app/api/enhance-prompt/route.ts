import { recordAIUsageForUser, tryConsumeFreeQuota, updateAIUsageTokensForUser } from "@/lib/ai-usage-core";
import { ENHANCE_PROMPT_SYSTEM } from "@/lib/ai/prompts";
import { enhancePromptRequestSchema } from "@/lib/ai/request-schema";
import { baseProviderOptions, myProvider } from "@/lib/ai/providers";
import { handleError } from "@/lib/error-response";
import { AI_REQUEST_FREE_TIER_LIMIT, MAX_CHAT_REQUEST_BYTES } from "@/lib/constants";
import { getCurrentUserId, logError } from "@/lib/shared";
import { validateSubscriptionAndUsage } from "@/lib/subscription";
import { AIPromptData } from "@/types/ai";
import { SubscriptionRequiredError, ValidationError } from "@/types/errors";
import { buildUserContentPartsFromPromptData } from "@/utils/ai/message-converter";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { smoothStream, streamText } from "ai";
import { headers } from "next/headers";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);
    const headersList = await headers();

    if (process.env.NODE_ENV !== "development") {
      const ip = clientIp(headersList);
      // 润色是轻量高频操作，限额比 generate-theme（5 次/60s）宽，但不能没有：
      // 否则这条链路既不计额度又不限流，等于把模型 token 免费开放。
      const { success } = await rateLimit(`enhance:${ip}`, {
        limit: 20,
        windowSeconds: 60,
      });
      if (!success) {
        return new Response("Rate limit exceeded. Please try again later.", { status: 429 });
      }
    }

    const subscriptionCheck = await validateSubscriptionAndUsage(userId);
    if (!subscriptionCheck.canProceed) {
      throw new SubscriptionRequiredError(subscriptionCheck.error, {
        requestsRemaining: subscriptionCheck.requestsRemaining,
      });
    }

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

    const model = myProvider.languageModel("prompt-enhancement");
    // 与 generate-theme 同一口径：润色也占免费额度，且在进入生成前原子写入。
    const usage = subscriptionCheck.isSubscribed
      ? await recordAIUsageForUser(userId, { modelId: model.modelId })
      : await tryConsumeFreeQuota({
          userId,
          quota: AI_REQUEST_FREE_TIER_LIMIT,
          modelId: model.modelId,
        });

    if (!usage) {
      throw new SubscriptionRequiredError(
        `You've reached your free limit of ${AI_REQUEST_FREE_TIER_LIMIT} requests. Please upgrade to continue.`,
        { requestsRemaining: 0 }
      );
    }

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
      onError: ({ error }) => {
        // 与 generate-theme 同口径：流式阶段的错误不会回到外层 catch
        if (
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "ResponseAborted")
        ) {
          return;
        }
        logError(error as Error, { action: "enhance-prompt-stream" });
      },
      experimental_transform: smoothStream({
        delayInMs: 10,
        chunking: "word",
      }),
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    return handleError(error, { route: "/api/enhance-prompt" });
  }
}
