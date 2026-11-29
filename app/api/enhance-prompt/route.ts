import { recordAIUsageForUser, tryConsumeFreeQuota, updateAIUsageTokensForUser } from "@/lib/ai-usage-core";
import { ENHANCE_PROMPT_SYSTEM } from "@/lib/ai/prompts";
import { baseProviderOptions, myProvider } from "@/lib/ai/providers";
import { handleError } from "@/lib/error-response";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";
import { getCurrentUserId, logError } from "@/lib/shared";
import { validateSubscriptionAndUsage } from "@/lib/subscription";
import { AIPromptData } from "@/types/ai";
import { SubscriptionRequiredError } from "@/types/errors";
import { buildUserContentPartsFromPromptData } from "@/utils/ai/message-converter";
import { Ratelimit } from "@upstash/ratelimit";
import { kv } from "@vercel/kv";
import { smoothStream, streamText } from "ai";
import { headers } from "next/headers";
import { NextRequest } from "next/server";

// 润色是轻量高频操作，限额比 generate-theme（5 次/60s）宽，但不能没有：
// 否则这条链路既不计额度又不限流，等于把模型 token 免费开放。
const ratelimit = new Ratelimit({
  redis: kv,
  limiter: Ratelimit.fixedWindow(20, "60s"),
});

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);
    const headersList = await headers();

    if (process.env.NODE_ENV !== "development") {
      const ip = headersList.get("x-forwarded-for") ?? "anonymous";
      const { success } = await ratelimit.limit(`enhance:${ip}`);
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

    const body = await req.json();
    const { prompt: _prompt, promptData }: { prompt: string; promptData: AIPromptData } = body;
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
