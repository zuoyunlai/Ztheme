import { oauthError, requireAuth } from "@/lib/oauth";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { getThemeForUser, updateThemeForUser } from "@/lib/theme-service";
import { isThemeNotFound, isValidationError } from "@/lib/error-identity";
import { jsonError } from "@/lib/error-response";
import { rateLimitResponse } from "@/lib/rate-limit";
import { summarizeThemeContrast } from "@/utils/contrast-check";
import { mergeThemeStylesWithDefaults, type PartialThemeStyles } from "@/utils/theme-styles";
import { themeStylesSchema, type ThemeStyles } from "@/types/theme";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 64 * 1024;

export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const limited = await rateLimitResponse(
    `v1:themes:read:${auth.tokenData.userId}`,
    { limit: 120, windowSeconds: 60 }
  );
  if (limited) return limited;

  const { themeId } = await params;

  const theme = await getThemeForUser(auth.tokenData.userId, themeId);

  if (!theme) {
    return oauthError("not_found", "Theme not found", 404);
  }

  return Response.json({ data: theme });
}

/**
 * PATCH /api/v1/themes/<id> —— agent 更新自己账号下的主题（`themes:write`）。
 *
 * 与 POST 同一道对比度闸门；只传 name 时不跑判定（没改颜色就不该被色值卡住）。
 * 归属校验在 updateTheme 里（他人主题按不存在处理，与 GET 口径一致）。
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ themeId: string }> }
) {
  const auth = await requireAuth(req, "themes:write");
  if (auth.error) return auth.error;

  const limited = await rateLimitResponse(
    `v1:themes:write:${auth.tokenData.userId}`,
    { limit: 30, windowSeconds: 60 }
  );
  if (limited) return limited;

  const { themeId } = await params;

  let body: { name?: unknown; styles?: unknown };
  try {
    body = (await readJsonWithLimit(req, MAX_BODY_BYTES)) as { name?: unknown; styles?: unknown };
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json({ error: "body_too_large" }, { status: 413 });
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      return Response.json({ error: "invalid_json" }, { status: 400 });
    }
    throw error;
  }

  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  let styles: ThemeStyles | undefined;
  if (body.styles && typeof body.styles === "object") {
    const parsed = themeStylesSchema.safeParse(
      mergeThemeStylesWithDefaults(body.styles as PartialThemeStyles)
    );
    if (!parsed.success) {
      return jsonError("VALIDATION_ERROR", "invalid_styles", parsed.error.flatten(), 400);
    }
    styles = parsed.data;
  }
  if (!name && !styles) {
    return Response.json({ error: "no_update" }, { status: 400 });
  }

  let contrast = undefined;
  if (styles) {
    contrast = summarizeThemeContrast(styles);
    const judged = contrast.judged.light + contrast.judged.dark;
    if (contrast.fails.length > 0 || contrast.unknown.length > 0 || judged === 0) {
      return Response.json(
        {
          error: "contrast_failed",
          message: "对比度不达标或无法判定，未写入。请调整后重试。",
          details: contrast,
        },
        { status: 422 }
      );
    }
  }

  try {
    // updateTheme 返回原始记录（不是 ActionResult），抛错表示不存在/校验失败
    const updated = await updateThemeForUser(auth.tokenData.userId, {
      id: themeId,
      name,
      styles,
    });
    return Response.json({
      data: { id: updated.id, name: updated.name, url: "/editor/theme/" + updated.id },
      ...(contrast ? { contrast } : {}),
    });
  } catch (error) {
    if (isThemeNotFound(error)) {
      return oauthError("not_found", "Theme not found", 404);
    }
    if (isValidationError(error)) {
      return Response.json({ error: "invalid_theme", message: error.message }, { status: 400 });
    }
    throw error;
  }
}
