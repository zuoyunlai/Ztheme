import { oauthError, requireAuth } from "@/lib/oauth";
import { getThemeForUser, updateThemeForUser } from "@/lib/theme-service";
import {
  checkThemeContrastGate,
  readThemeWriteBody,
  readThemeWriteFields,
} from "@/lib/theme-write-gate";
import { isThemeNotFound, isValidationError } from "@/lib/error-identity";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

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

  const { themeId } = await params;

  const read = await readThemeWriteBody(req);
  if (!read.ok) return read.response;

  const { name, styles } = readThemeWriteFields(read.body);
  if (!name && !styles) {
    return Response.json({ error: "no_update" }, { status: 400 });
  }

  let contrast = undefined;
  if (styles) {
    // 与 POST 同一道闸门；只传 name 时不跑判定（没改颜色就不该被色值卡住）。
    const gate = checkThemeContrastGate(styles);
    if (!gate.ok) return gate.response;
    contrast = gate.contrast;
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
