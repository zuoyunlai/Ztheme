import { NextRequest } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";

import { deriveBrandSchema } from "@/lib/ai/assist-schemas";
import { BRAND_DERIVE_SYSTEM } from "@/lib/ai/prompts";
import { getMyProvider } from "@/lib/ai/providers";
import { chargeAiRequest, recordAiTokens, startAiRequest, runAiCall } from "@/lib/ai/route-guard";
import { handleError } from "@/lib/error-response";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { ValidationError } from "@/types/errors";
import { themeStylePropsSchema } from "@/types/theme";
import { buildBrandDeriveInput, finalizeBrandSuggestion } from "@/utils/ai/brand-derive";

/**
 * POST /api/ai/derive-brand
 *
 * 从当前品牌颜色 + 一句目标，推导第二个品牌的颜色 token。
 * 结果只回给编辑器本地品牌集，不落库。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;

const tokenSet = themeStylePropsSchema.partial();

const requestSchema = z.object({
  goal: z.string().trim().min(1).max(200),
  base: z.object({ light: tokenSet, dark: tokenSet }),
});

export async function POST(req: NextRequest) {
  try {
    const { userId, subscriptionCheck } = await startAiRequest(req, {
      bucket: "ai-derive-brand",
      feature: "derive-brand",
      limit: 8,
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
    if (!parsed.success) throw new ValidationError("品牌推导参数无效");

    const model = getMyProvider().languageModel("prompt-enhancement");
    const usage = await chargeAiRequest(
      userId,
      subscriptionCheck.isSubscribed,
      model.modelId,
      "derive-brand"
    );

    const generated = await runAiCall(userId, usage, () =>
      generateObject({
        model,
        schema: deriveBrandSchema,
        system: BRAND_DERIVE_SYSTEM,
        prompt: JSON.stringify(buildBrandDeriveInput(parsed.data.base, parsed.data.goal)),
        temperature: 0.5,
        maxOutputTokens: 900,
      })
    );
    await recordAiTokens(userId, usage.id, generated.usage, "derive-brand");

    const brand = finalizeBrandSuggestion(
      generated.object.light as Record<string, unknown>,
      generated.object.dark as Record<string, unknown>
    );

    return Response.json({
      light: brand.light,
      dark: brand.dark,
      note: generated.object.note?.slice(0, 300),
    });
  } catch (error) {
    return handleError(error, { route: "/api/ai/derive-brand" });
  }
}
