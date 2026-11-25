import { themeStylesOutputSchema } from "@/lib/ai/generate-theme";
import { baseProviderOptions, myProvider, needsJsonHint } from "@/lib/ai/providers";
import { AdditionalAIContext } from "@/types/ai";
import { streamObject, tool } from "ai";
import z from "zod";

export const THEME_GENERATION_TOOLS = {
  generateTheme: tool({
    description: `Generates a complete shadcn/ui theme (light and dark) based on the current conversation context. Use this tool once you have a clear understanding of the user's request, which may include a text prompt, images, an SVG, or a base theme reference (@[theme_name]).`,
    inputSchema: z.object({}),
    outputSchema: themeStylesOutputSchema,
    execute: async (_input, { messages, abortSignal, toolCallId, experimental_context }) => {
      const { writer } = experimental_context as AdditionalAIContext;

      const { partialObjectStream, object } = streamObject({
        abortSignal,
        model: myProvider.languageModel("theme-generation"),
        providerOptions: baseProviderOptions,
        schema: themeStylesOutputSchema,
        messages,
        // DeepSeek 等国产服务在 response_format=json_object 时要求 prompt 内出现 "json"，
        // 否则直接 400（Prompt must contain the word 'json'）。Gemini 不需要这句。
        ...(needsJsonHint
          ? { system: "严格以 JSON 对象输出主题样式，不要输出 Markdown 代码块或任何解释文字。" }
          : {}),
      });

      for await (const chunk of partialObjectStream) {
        writer.write({
          id: toolCallId,
          type: "data-generated-theme-styles",
          data: { status: "streaming", themeStyles: chunk },
          transient: true,
        });
      }

      const themeStyles = await object;

      writer.write({
        id: toolCallId,
        type: "data-generated-theme-styles",
        data: { status: "ready", themeStyles },
        transient: true,
      });

      return themeStyles;
    },
  }),
};
