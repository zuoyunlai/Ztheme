import { oauthError, requireAuth } from "@/lib/oauth";
import { rateLimitResponse } from "@/lib/rate-limit";
import { getThemeVersionDiffForUser } from "@/lib/theme-version-service";
import { NextRequest } from "next/server";

/**
 * GET /api/v1/themes/<id>/diff?from=1&to=2 —— 令牌级差异（`themes:read`）。
 * 复用 getThemeVersionDiff（含归属校验与稳定的 scope×token 排序）。
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const limited = await rateLimitResponse(
    `v1:themes:read:${auth.tokenData.userId}`,
    { limit: 120, windowSeconds: 60 }
  );
  if (limited) return limited;

  const { themeId } = await params;
  const url = new URL(req.url);
  const from = Number(url.searchParams.get("from"));
  const to = Number(url.searchParams.get("to"));

  const result = await getThemeVersionDiffForUser(auth.tokenData.userId, themeId, from, to);
  if (!result.success) {
    const message = result.error?.message ?? "Theme not found";
    const status = /无效的版本号|缺少主题 ID/.test(message) ? 400 : 404;
    return oauthError(status === 400 ? "invalid_request" : "not_found", message, status);
  }
  return Response.json({ data: result.data });
}
