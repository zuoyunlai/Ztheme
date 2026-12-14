import { getOAuthUserProfile, oauthError, requireAuth } from "@/lib/oauth";
import { rateLimitResponse } from "@/lib/rate-limit";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, "profile:read");
  if (auth.error) return auth.error;

  const limited = await rateLimitResponse(
    `v1:me:${auth.tokenData.userId}`,
    { limit: 120, windowSeconds: 60 }
  );
  if (limited) return limited;

  const profile = await getOAuthUserProfile(auth.tokenData.userId);

  if (!profile) {
    return oauthError("invalid_token", "User not found", 401);
  }

  return Response.json({
    data: {
      ...profile,
      // 与 userinfo 同口径：邮箱当前未接验证，依赖方不得据此做身份绑定
      email_verified: profile.emailVerified,
    },
  });
}
