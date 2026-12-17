import { oauthError, requireAuth } from "@/lib/oauth";
import { getThemeVersionDiffForUser } from "@/lib/theme-version-service";
import { ErrorCode } from "@/types/errors";
import { NextRequest } from "next/server";

/**
 * GET /api/v1/themes/<id>/diff?from=1&to=2 —— 令牌级差异（`themes:read`）。
 * 复用 getThemeVersionDiff（含归属校验与稳定的 scope×token 排序）。
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const { themeId } = await params;
  const url = new URL(req.url);
  const from = Number(url.searchParams.get("from"));
  const to = Number(url.searchParams.get("to"));

  const result = await getThemeVersionDiffForUser(auth.tokenData.userId, themeId, from, to);
  if (!result.success) {
    const message = result.error?.message ?? "Theme not found";
    const invalid = result.error?.code === ErrorCode.VALIDATION_ERROR;
    return oauthError(
      invalid ? "invalid_request" : "not_found",
      message,
      invalid ? 400 : 404
    );
  }
  return Response.json({ data: result.data });
}
