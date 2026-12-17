import { oauthError, requireAuth } from "@/lib/oauth";
import { listThemeVersionsForUser } from "@/lib/theme-version-service";
import { ErrorCode } from "@/types/errors";
import { NextRequest } from "next/server";

/**
 * GET /api/v1/themes/<id>/versions —— 版本列表（`themes:read`）。
 *
 * agent 写完要能自己核对「这次到底改了什么、是不是又退回去了」，
 * 所以把已有的 listThemeVersions 暴露成 HTTP；归属校验沿用 action（他人主题按 404）。
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ themeId: string }> }) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const { themeId } = await params;
  const result = await listThemeVersionsForUser(auth.tokenData.userId, themeId);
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
