import { themeStylesOutputSchema } from "@/lib/ai/generate-theme";
import { defaultThemeState } from "@/config/theme";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { solveStyles } from "@/utils/contrast-solve";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { sanitizeThemeValues } from "@/utils/theme-value-guard";
import type { ThemeStyles, ThemeStylesWithoutSpacing } from "@/types/theme";
import { baseProviderOptions, myProvider, needsJsonHint } from "@/lib/ai/providers";
import { AdditionalAIContext } from "@/types/ai";
import { parsePartialJson, streamObject, streamText, tool } from "ai";
import z from "zod";

/**
 * 模型输出只保证「是字符串」，不保证是安全颜色/CSS 值。
 * 求解器会原样搬运它不认识的键，所以必须在求值前归一：非法色回退默认集，
 * 声明逃逸（url()/expression 之类）在这里被清掉，之后 stream 与落盘拿到的
 * 是同一份安全结果。
 */
function sanitizeModelStyles(styles: ThemeStylesWithoutSpacing): ThemeStylesWithoutSpacing {
  const candidate = {
    light: { ...defaultThemeState.styles.light, ...styles.light },
    dark: { ...defaultThemeState.styles.dark, ...styles.dark },
  } as ThemeStyles;
  const normalized = sanitizeThemeStyles(candidate, defaultThemeState.styles).styles;
  const guarded = sanitizeThemeValues(normalized, defaultThemeState.styles).styles;
  return { light: guarded.light, dark: guarded.dark };
}

/** 从模型输出里抠出 JSON 主体：去掉 ```json 围栏与前后多余文字 */
function extractJsonCandidate(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced?.[1] ?? text).trim();
  const start = body.search(/[[{]/);
  return start >= 0 ? body.slice(start) : body;
}

export const THEME_GENERATION_TOOLS = {
  generateTheme: tool({
    description: `Generates a complete shadcn/ui theme (light and dark) based on the current conversation context. Use this tool once you have a clear understanding of the user's request, which may include a text prompt, images, an SVG, or a base theme reference (@[theme_name]). The theme must always be produced through this tool call; never write theme JSON or token values into the assistant message text. Also pass a short suggestedName (2-8 characters in the user's language) so the save dialog can prefill it; the user can rename it later.`,
    inputSchema: z.object({
      /** 只是保存对话框的预填建议；最终名字由用户确认 */
      suggestedName: z.string().max(24).optional(),
    }),
    outputSchema: themeStylesOutputSchema,
    // v7 用「每个工具自带的 contextSchema + 调用的 toolsContext」替换 experimental_context。
    // writer 是流对象，无法用 zod 校验，这里只借 z.custom 声明类型。
    contextSchema: z.custom<AdditionalAIContext>(),
    execute: async (_input, { messages, abortSignal, toolCallId, context }) => {
      const { writer, brief } = context as AdditionalAIContext;
      // 内层调用只吃 messages/system，不读外层 instructions；不把 brief 带进来，约束就只是装饰。
      // AI SDK v7 不允许 messages 里出现 system 角色，所以国内路径拼进 system，Gemini 路径用一条前置 user 消息。
      const pairs = PRESET_CHECKS.pairs as [string, string, number][];

      // 国产服务商（DeepSeek 等）：只支持 response_format=json_object，且要求 prompt 里出现 "json"，
      // 不支持 json_schema。因此这里不走 streamObject，改成「提示词约定 Schema + 流式 JSON 解析」。
      if (needsJsonHint) {
        // zod 4 自带 JSON Schema 导出；reused: "inline" 等价于原先的 $refStrategy: "none"
        const schemaJson = z.toJSONSchema(themeStylesOutputSchema, { reused: "inline" });
        const system = [
          brief,
          "你是一个主题生成器。只输出一个 JSON 对象：不要解释、不要 Markdown 代码块包裹、不要多余文字。",
          "JSON 必须符合下面的 JSON Schema：",
          JSON.stringify(schemaJson),
        ]
          .filter(Boolean)
          .join("\n\n");

        const result = streamText({
          abortSignal,
          maxOutputTokens: 4096,
          model: myProvider.languageModel("theme-generation"),
          providerOptions: baseProviderOptions,
          messages,
          system,
        });

        let acc = "";
        for await (const delta of result.textStream) {
          acc += delta;
          const { value } = await parsePartialJson(extractJsonCandidate(acc));
          if (value) {
            writer.write({
              id: toolCallId,
              type: "data-generated-theme-styles",
              data: {
                status: "streaming",
                themeStyles: value as unknown as z.infer<typeof themeStylesOutputSchema>,
              },
              transient: true,
            });
          }
        }

        const { value } = await parsePartialJson(extractJsonCandidate(acc));
        const parsed = themeStylesOutputSchema.safeParse(value);
        if (!parsed.success) {
          // 把原始输出打出来，方便在 dev 日志里定位是「没吐 JSON」还是「字段缺失」
          console.error(
            "[theme-generation] JSON 校验失败",
            JSON.stringify({
              issues: parsed.error.issues.slice(0, 3).map((i) => ({ path: i.path.join("."), message: i.message })),
              raw: acc.slice(0, 600),
            })
          );
          throw new Error(
            `模型返回的主题 JSON 不符合 Schema：${parsed.error.issues[0]?.message ?? "未知错误"}`
          );
        }

        // 求解结果必须**同时**用于流与返回值：此前只写进流、返回未求解的 parsed.data，
        // 用户看到的是修好的，落盘的却是没过对比度的（在线抽样里 wellness-calm 的 2.95 就是这么来的）。
        // 先过滤再求解：非法色回退默认集后，求解结果才是真正可落盘的安全值。
        const solved = solveStyles(sanitizeModelStyles(parsed.data), pairs);
        writer.write({
          id: toolCallId,
          type: "data-generated-theme-styles",
          data: { status: "ready", themeStyles: solved },
          transient: true,
        });

        return solved;
      }

      // Gemini：原生支持结构化输出
      const { partialObjectStream, object } = streamObject({
        abortSignal,
        maxOutputTokens: 4096,
        model: myProvider.languageModel("theme-generation"),
        providerOptions: baseProviderOptions,
        schema: themeStylesOutputSchema,
        system: brief,
        messages,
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
      const solved = solveStyles(sanitizeModelStyles(themeStyles), pairs);

      writer.write({
        id: toolCallId,
        type: "data-generated-theme-styles",
        data: { status: "ready", themeStyles: solved },
        transient: true,
      });

      return solved;
    },
  }),
};
