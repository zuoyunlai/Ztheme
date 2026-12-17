import { getOAuthUserProfile, oauthError, requireAuth } from "@/lib/oauth";
import { NextRequest } from "next/server";

/**
 * OpenID Connect-style userinfo endpoint.
 * Returns flat user fields for compatibility with generic OAuth clients
 * (e.g. Better Auth's genericOAuth plugin).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, "profile:read");
  if (!auth.tokenData) {
    return auth.error;
  }

  const profile = await getOAuthUserProfile(auth.tokenData.userId);

  if (!profile) {
    return oauthError("invalid_token", "User not found", 401);
  }

  return Response.json({
    sub: profile.id,
    name: profile.name,
    email: profile.email,
    // 邮箱目前**未经验证**（未接邮件验证）：依赖方不能拿它做身份绑定或发信。
    email_verified: profile.emailVerified,
    picture: profile.image,
  });
}
