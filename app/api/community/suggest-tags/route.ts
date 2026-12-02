import { NextRequest } from "next/server";
import { generateObject } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { suggestTagsSchema } from "@/lib/ai/assist-schemas";
import { COMMUNITY_TAGS_SYSTEM } from "@/lib/ai/prompts";
import { myProvider } from "@/lib/ai/providers";
import { chargeAiRequest, recordAiTokens, startAiRequest, runAiCall } from "@/lib/ai/route-guard";
import { handleError } from "@/lib/error-response";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { ThemeNotFoundError, ValidationError } from "@/types/errors";
import type { ThemeStyles } from "@/types/theme";
import { buildCommunityTagInput, sanitizeSuggestedTags } from "@/utils/ai/community-tags";

/**
 * POST /api/community/suggest-tags
 *
 * 只给标签与一句话简介建议，不发布、不落库；标签仍会被服务端过滤。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 4 * 1024;

const requestSchema = z.object({
  themeId: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  try {
    const { userId, subscriptionCheck } = await startAiRequest(req, {
      bucket: "ai-community-tags",
      feature: "suggest-tags",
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
    if (!parsed.success) throw new ValidationError("themeId 无效");

    const [owned] = await db
      .select()
      .from(themeTable)
      .where(and(eq(themeTable.id, parsed.data.themeId), eq(themeTable.userId, userId)))
      .limit(1);
    if (!owned) throw new ThemeNotFoundError();

    const model = myProvider.languageModel("prompt-enhancement");
    const usage = await chargeAiRequest(
      userId,
      subscriptionCheck.isSubscribed,
      model.modelId,
      "suggest-tags"
    );

    const generated = await runAiCall(userId, usage, () =>
      generateObject({
        model,
        schema: suggestTagsSchema,
        system: COMMUNITY_TAGS_SYSTEM,
        prompt: JSON.stringify(buildCommunityTagInput(owned.name, owned.styles as ThemeStyles)),
        temperature: 0.4,
        maxOutputTokens: 300,
      })
    );
    await recordAiTokens(userId, usage.id, generated.usage, "community-tags");

    return Response.json({
      tags: sanitizeSuggestedTags(generated.object.tags),
      summary: generated.object.summary.slice(0, 160),
    });
  } catch (error) {
    return handleError(error, { route: "/api/community/suggest-tags" });
  }
}
