import { db } from "@/db";
import { oauthToken } from "@/db/schema";
import { authenticateClient, hashToken, oauthError, oauthRateLimit } from "@/lib/oauth";
import { and, eq, or } from "drizzle-orm";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  const limited = await oauthRateLimit(req, "oauth-revoke", 60);
  if (limited) return limited;

  const body = await req.formData().catch(() => null);
  if (!body) {
    return oauthError("invalid_request", "Request body must be form-encoded");
  }

  const token = body.get("token") as string | null;
  if (!token) {
    return oauthError("invalid_request", "Missing required parameter: token");
  }

  // RFC 7009：机密客户端吊销必须鉴权，且只能吊销自己签发的令牌。
  // 不做这层校验，任何拿到 token 字符串的人都能把用户踢下线。
  const clientId = body.get("client_id") as string | null;
  const clientSecret = body.get("client_secret") as string | null;
  if (!clientId || !clientSecret) {
    return oauthError("invalid_client", "Client authentication required", 401);
  }

  const app = await authenticateClient(clientId, clientSecret);
  if (!app) {
    return oauthError("invalid_client", "Invalid client credentials", 401);
  }

  const tokenHash = hashToken(token);

  // Try to match as access token or refresh token（仅限本客户端签发的那条）
  const [record] = await db
    .select({ id: oauthToken.id })
    .from(oauthToken)
    .where(
      and(
        eq(oauthToken.appId, app.id),
        or(
          eq(oauthToken.accessTokenHash, tokenHash),
          eq(oauthToken.refreshTokenHash, tokenHash)
        )
      )
    )
    .limit(1);

  if (record) {
    await db
      .update(oauthToken)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(eq(oauthToken.id, record.id));
  }

  // RFC 7009: always return 200 even if token not found
  return new Response(null, { status: 200 });
}
