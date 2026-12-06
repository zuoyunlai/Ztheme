import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { oauthError, requireAuth } from "@/lib/oauth";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { updateThemeForUser } from "@/lib/theme-service";
import { summarizeThemeContrast } from "@/utils/contrast-check";
import type { ThemeStyles } from "@/types/theme";
import { eq, and } from "drizzle-orm";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 64 * 1024;

export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const { themeId } = await params;

  const [theme] = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      styles: themeTable.styles,
      createdAt: themeTable.createdAt,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, auth.tokenData.userId)))
    .limit(1);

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
  const styles =
    body.styles && typeof body.styles === "object" ? (body.styles as ThemeStyles) : undefined;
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
    const err = error as Error & { name?: string };
    if (err?.name === "ThemeNotFoundError") {
      return oauthError("not_found", "Theme not found", 404);
    }
    if (err?.name === "ValidationError") {
      return Response.json({ error: "invalid_theme", message: err.message }, { status: 400 });
    }
    throw error;
  }
}
