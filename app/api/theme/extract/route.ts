import { NextRequest } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";

import { extractedThemeSchema } from "@/lib/ai/assist-schemas";
import { THEME_EXTRACT_SYSTEM } from "@/lib/ai/prompts";
import { getMyProvider } from "@/lib/ai/providers";
import { chargeAiRequest, recordAiTokens, startAiRequest, runAiCall } from "@/lib/ai/route-guard";
import { handleError } from "@/lib/error-response";
import { safeFetchText } from "@/lib/safe-fetch";
import {
  extractInlineStyles,
  extractStylesheetHrefs,
  extractThemeSignals,
} from "@/lib/theme-extract-signals";
import { ValidationError } from "@/types/errors";
import { themeStylePropsSchema, type ThemeStyles } from "@/types/theme";
import { verifyTheme } from "@/utils/theme-verified";
import { sanitizeThemeStyles } from "@/utils/theme-sanitize";
import { sanitizeThemeValues } from "@/utils/theme-value-guard";
import { defaultThemeState } from "@/config/theme";
import { mergeThemeStylesWithDefaults } from "@/utils/theme-styles";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";

/**
 * POST /api/theme/extract
 *
 * 从公开网页提取主题信号，交给模型映射到 shadcn token。
 * 结果只返回给调用方，不落库；所有值都要过 sanitize + verifyTheme。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 4 * 1024;
const MAX_STYLESHEETS = 3;

const requestSchema = z.object({
  url: z.string().url().max(2000),
});

export async function POST(req: NextRequest) {
  try {
    const { userId, subscriptionCheck } = await startAiRequest(req, {
      bucket: "ai-theme-extract",
      feature: "theme-extract",
      limit: 5,
    });

    let body: unknown;
    try {
      body = await readJsonWithLimit(req, MAX_BODY_BYTES);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) throw new ValidationError("请求体过大");
      if (error instanceof RequestBodyInvalidJsonError) {
        throw new ValidationError("请求体不是合法 JSON");
      }
      throw error;
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("URL 无效");

    const page = await safeFetchText(parsed.data.url, { maxBytes: 512 * 1024 });

    const cssTexts = [page.text];
    if (/text\/html/i.test(page.contentType)) {
      cssTexts.length = 0;
      cssTexts.push(...extractInlineStyles(page.text));
      for (const href of extractStylesheetHrefs(page.text, page.url, MAX_STYLESHEETS)) {
        try {
          const sheet = await safeFetchText(href, { maxBytes: 128 * 1024 });
          if (/text\/css/i.test(sheet.contentType)) cssTexts.push(sheet.text);
        } catch {
          // 单个样式表抓不到不影响整体
        }
      }
    }

    const signals = extractThemeSignals(cssTexts);
    if (signals.colors.length === 0 && Object.keys(signals.variables).length === 0) {
      throw new ValidationError("页面里没有可识别的颜色或 CSS 变量");
    }

    const model = getMyProvider().languageModel("prompt-enhancement");
    const usage = await chargeAiRequest(
      userId,
      subscriptionCheck.isSubscribed,
      model.modelId,
      "theme-extract"
    );

    const generated = await runAiCall(userId, usage, () =>
      generateObject({
        model,
        schema: extractedThemeSchema,
        system: THEME_EXTRACT_SYSTEM,
        prompt: JSON.stringify(signals),
        temperature: 0.2,
        maxOutputTokens: 1600,
      })
    );
    await recordAiTokens(userId, usage.id, generated.usage, "theme-extract");

    const light = themeStylePropsSchema.partial().parse(generated.object.light);
    const dark = themeStylePropsSchema.partial().parse(generated.object.dark);
    const merged = mergeThemeStylesWithDefaults({ light, dark });
    const sanitizedColors = sanitizeThemeStyles(merged, defaultThemeState.styles).styles;
    const { styles: safeStyles } = sanitizeThemeValues(sanitizedColors, defaultThemeState.styles);
    const verification = verifyTheme("extracted", "从网页提取", safeStyles);

    return Response.json({
      styles: safeStyles satisfies ThemeStyles,
      signals: {
        colors: signals.colors,
        variableCount: Object.keys(signals.variables).length,
        fonts: signals.fonts,
      },
      verification: {
        ok: verification.ok,
        contrast: {
          ok: verification.contrast.ok,
          fails: verification.contrast.fails,
          unknown: verification.contrast.unknown,
        },
        rules: { ok: verification.rules.ok, failed: verification.rules.failed },
        cjk: verification.cjk,
      },
      note: generated.object.note,
    });
  } catch (error) {
    return handleError(error, { route: "/api/theme/extract" });
  }
}
