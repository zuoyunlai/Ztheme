import { recordAIUsageForUser, tryConsumeFreeQuota, updateAIUsageTokensForUser } from "@/lib/ai-usage-core";
import { THEME_GENERATION_TOOLS } from "@/lib/ai/generate-theme/tools";
import { GENERATE_THEME_SYSTEM } from "@/lib/ai/prompts";
import { generateThemeRequestSchema } from "@/lib/ai/request-schema";
import { getLocale } from "@/i18n/server";
import { buildGenerationBrief, buildShortlist, buildShortlistInstructions, extractLastUserText } from "@/lib/ai/shortlist";
import { formatReplyLanguageRule, pickReplyLanguage } from "@/utils/ai/reply-language";
import { sanitizeSuggestedName } from "@/utils/ai/suggested-name";
import { baseProviderOptions, myProvider } from "@/lib/ai/providers";
import { handleError } from "@/lib/error-response";
import { AI_REQUEST_FREE_TIER_LIMIT, MAX_CHAT_REQUEST_BYTES } from "@/lib/constants";
import { getCurrentUserId, logError } from "@/lib/shared";
import { validateSubscriptionAndUsage } from "@/lib/subscription";
import { AdditionalAIContext, ChatMessage } from "@/types/ai";
import { SubscriptionRequiredError, ValidationError } from "@/types/errors";
import { convertMessagesToModelMessages } from "@/utils/ai/message-converter";
import { rateLimit } from "@/lib/rate-limit";
import { createUIMessageStream, createUIMessageStreamResponse, isStepCount, streamText } from "ai";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { summarizeThemeContrast } from "@/utils/contrast-check";

export async function POST(req: NextRequest) {
  try {
    const userId = await getCurrentUserId(req);
    const headersList = await headers();

    if (process.env.NODE_ENV !== "development") {
      const ip = headersList.get("x-forwarded-for") ?? "anonymous";
      const { success, limit, reset, remaining } = await rateLimit(ip, {
        limit: 5,
        windowSeconds: 60,
      });

      if (!success) {
        return new Response("Rate limit exceeded. Please try again later.", {
          status: 429,
          headers: {
            "X-RateLimit-Limit": limit.toString(),
            "X-RateLimit-Remaining": remaining.toString(),
            "X-RateLimit-Reset": reset.toString(),
          },
        });
      }
    }

    const subscriptionCheck = await validateSubscriptionAndUsage(userId);

    if (!subscriptionCheck.canProceed) {
      throw new SubscriptionRequiredError(subscriptionCheck.error, {
        requestsRemaining: subscriptionCheck.requestsRemaining,
      });
    }

    const { messages }: { messages: ChatMessage[] } = await (async () => {
      const contentLength = Number(req.headers.get("content-length") ?? 0);
      if (contentLength > MAX_CHAT_REQUEST_BYTES) {
        throw new ValidationError("请求体过大，请缩短对话或移除图片");
      }

      let body: unknown;
      try {
        body = await req.json();
      } catch {
        throw new ValidationError("请求体不是合法 JSON");
      }

      const parsed = generateThemeRequestSchema.safeParse(body);
      if (!parsed.success) {
        throw new ValidationError("生成请求参数无效", parsed.error.format());
      }
      // chunked 请求可能没有 content-length，解析后再按字节大小兜底一次
      if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_CHAT_REQUEST_BYTES) {
        throw new ValidationError("请求体过大，请缩短对话或移除图片");
      }
      return { messages: parsed.data.messages as unknown as ChatMessage[] };
    })();
    // 检索前置（切片 A）：先从自有预设里收敛候选，把「选型」变成可复现的检索。
    // 读不出信号时返回空数组，此时行为与改动前完全一致。
    const shortlist = buildShortlist(messages);
    // 回复语言：用户消息语言优先，界面语言（cookie）兜底；判断逻辑在 utils/ai/reply-language.ts
    const uiLocale = await getLocale();
    const replyLanguageRule = formatReplyLanguageRule(pickReplyLanguage(extractLastUserText(messages), uiLocale));
    const modelMessages = await convertMessagesToModelMessages(messages);

    // 进入流式生成前就占用一次额度：客户端中断也会计入，token 在 onEnd 回填。
    // 免费额度由原子占用最终裁决；前面的校验只用于尽早提示与识别订阅身份。
    const model = myProvider.languageModel("base");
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

    const stream = createUIMessageStream<ChatMessage>({
      execute: ({ writer }) => {
        const context: AdditionalAIContext = { writer };

        const result = streamText({
          abortSignal: req.signal,
          maxOutputTokens: 2048,
          model: model,
          providerOptions: baseProviderOptions,
          instructions: [
            GENERATE_THEME_SYSTEM,
            shortlist.length ? buildShortlistInstructions(shortlist) : "",
            replyLanguageRule,
          ]
            .filter(Boolean)
            .join("\n\n"),
          messages: modelMessages,
          tools: THEME_GENERATION_TOOLS,
          stopWhen: isStepCount(5),
          onError: ({ error }) => {
            // 流式阶段抛错不会再经过外层 catch，这里必须显式上报
            if (
              error instanceof Error &&
              (error.name === "AbortError" || error.name === "ResponseAborted")
            ) {
              return;
            }
            logError(error as Error, { action: "generate-theme-stream" });
          },
          onEnd: async (result) => {
            const { totalUsage } = result;
            try {
              await updateAIUsageTokensForUser(
                userId,
                usage.id,
                totalUsage.inputTokens ?? 0,
                totalUsage.outputTokens ?? 0
              );
            } catch (error) {
              logError(error as Error, { action: "updateAIUsageTokens", totalUsage });
            }
          },
          toolsContext: {
            generateTheme: {
              ...context,
              // 检索候选与硬约束必须进入内层产值调用，否则只影响外层规划那句话
              brief: buildGenerationBrief(messages),
            },
          },
        });

        // 模型在 tool-call 里给的建议名要留到 tool-result 才能随 metadata 发出去
        let suggestedName: string | undefined;
        writer.merge(
          result.toUIMessageStream({
            messageMetadata: ({ part }) => {
              // `toolName` is not typed for some reason, must be kept in sync with the actual tool names
              if (part.type === "tool-call" && part.toolName === "generateTheme") {
                suggestedName = sanitizeSuggestedName((part as { input?: { suggestedName?: unknown } }).input?.suggestedName);
                return undefined;
              }
              if (part.type === "tool-result" && part.toolName === "generateTheme") {
                // 把判定结果一起带回前端/agent：让「生成即过闸门」有可读的证据，
                // 而不是等用户落地后才发现白字压浅底
                const styles = part.output as Parameters<typeof summarizeThemeContrast>[0];
                return {
                  themeStyles: part.output,
                  contrast: summarizeThemeContrast(styles),
                  // 让用户看见这次参考了哪几套（检索结果之前完全不可见）
                  basedOn: shortlist.map((item) => ({ slug: item.slug, label: item.label })),
                  suggestedName,
                };
              }
            },
          })
        );
      },
    });

    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "ResponseAborted")
    ) {
      return new Response("Request aborted by user", { status: 499 });
    }

    return handleError(error, { route: "/api/generate-theme" });
  }
}
