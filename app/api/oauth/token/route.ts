import { db } from "@/db";
import { clientIp } from "@/lib/rate-limit";
import {
  RequestBodyTooLargeError,
  readTextWithLimit,
} from "@/lib/read-json-with-limit";
import { oauthAuthorizationCode, oauthToken } from "@/db/schema";
import {
  oauthAuthFailureLimit,
  authenticateClient,
  claimRefreshToken,
  createTokenPair,
  hashToken,
  oauthError,
  oauthRateLimit,
  validateRequestedScopes,
  verifyCodeChallenge,
} from "@/lib/oauth";
import { eq, and, isNull } from "drizzle-orm";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  // client_id 维度放在**认证失败**那条路径上（oauthAuthFailureLimit）——
  // 那时 body 已解析，不必在这里提前读表单。
  const limited = await oauthRateLimit(req, "oauth-token", 120);
  if (limited) return limited;

  // OAuth token 端点未认证，不能直接 formData()：chunked 请求没有
  // content-length，超大 body 会先整块进内存。先按字节上限读文本再解析。
  let body: FormData | null = null;
  try {
    const text = await readTextWithLimit(req, MAX_BODY_BYTES);
    const contentType = req.headers.get("content-type") ?? "";
    body = await new Response(text, {
      headers: contentType ? { "content-type": contentType } : undefined,
    }).formData();
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json(
        { error: "invalid_request", error_description: "request body too large" },
        { status: 413 }
      );
    }
    body = null;
  }
  if (!body) {
    return oauthError("invalid_request", "Request body must be form-encoded");
  }

  const grantType = body.get("grant_type") as string | null;

  if (grantType === "authorization_code") {
    return handleAuthorizationCode(body, req);
  }

  if (grantType === "refresh_token") {
    return handleRefreshToken(body, req);
  }

  return oauthError("unsupported_grant_type", "Supported: authorization_code, refresh_token");
}

async function handleAuthorizationCode(body: FormData, req: Request) {
  const clientId = body.get("client_id") as string | null;
  const clientSecret = body.get("client_secret") as string | null;
  const code = body.get("code") as string | null;
  const redirectUri = body.get("redirect_uri") as string | null;
  const codeVerifier = body.get("code_verifier") as string | null;

  if (!clientId || !clientSecret || !code || !redirectUri) {
    return oauthError(
      "invalid_request",
      "Missing required parameters: client_id, client_secret, code, redirect_uri"
    );
  }

  // Authenticate the client
  const app = await authenticateClient(clientId, clientSecret);
  if (!app) {
    // R-04：认证失败要走**失败专用限流**。放大器的本质是拿半公开的 client_id
    // 反复提交错误 secret，让服务端每次都跑一遍 cost=10 的 bcrypt。
    const limited = await oauthAuthFailureLimit(clientId, clientIp(req.headers));
    if (limited) return limited;
    return oauthError("invalid_client", "Invalid client credentials", 401);
  }

  // Look up the authorization code
  const [authCode] = await db
    .select({
      id: oauthAuthorizationCode.id,
      expiresAt: oauthAuthorizationCode.expiresAt,
      redirectUri: oauthAuthorizationCode.redirectUri,
      codeChallenge: oauthAuthorizationCode.codeChallenge,
      codeChallengeMethod: oauthAuthorizationCode.codeChallengeMethod,
      userId: oauthAuthorizationCode.userId,
      scopes: oauthAuthorizationCode.scopes,
    })
    .from(oauthAuthorizationCode)
    .where(
      and(
        eq(oauthAuthorizationCode.codeHash, hashToken(code)),
        eq(oauthAuthorizationCode.appId, app.id),
        isNull(oauthAuthorizationCode.usedAt)
      )
    )
    .limit(1);

  if (!authCode) {
    return oauthError("invalid_grant", "Invalid or already used authorization code");
  }

  // Check expiry
  if (new Date() > authCode.expiresAt) {
    return oauthError("invalid_grant", "Authorization code expired");
  }

  // Check redirect URI matches
  if (authCode.redirectUri !== redirectUri) {
    return oauthError("invalid_grant", "redirect_uri mismatch");
  }

  // 应用被缩减 scope 后，旧授权码不能继续兑换超出范围的权限
  if (!validateRequestedScopes(app.scopes, authCode.scopes)) {
    return oauthError("invalid_grant", "Authorization scope is no longer allowed");
  }

  // Verify PKCE if code challenge was provided during authorization
  if (authCode.codeChallenge) {
    if (!codeVerifier) {
      return oauthError("invalid_request", "code_verifier required for PKCE");
    }
    if (
      !verifyCodeChallenge(
        codeVerifier,
        authCode.codeChallenge,
        authCode.codeChallengeMethod ?? "S256"
      )
    ) {
      return oauthError("invalid_grant", "PKCE verification failed");
    }
  }

  // 原子占用授权码：只在「仍未使用」时更新成功。
  // 先查再写在并发下会两次都通过校验，签发出两套令牌。
  const [claimed] = await db
    .update(oauthAuthorizationCode)
    .set({ usedAt: new Date() })
    .where(and(eq(oauthAuthorizationCode.id, authCode.id), isNull(oauthAuthorizationCode.usedAt)))
    .returning({ id: oauthAuthorizationCode.id });

  if (!claimed) {
    return oauthError("invalid_grant", "Authorization code already used");
  }

  // Create tokens
  const tokenResponse = await createTokenPair(app.id, authCode.userId, authCode.scopes);

  return Response.json(tokenResponse, {
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

async function handleRefreshToken(body: FormData, req: Request) {
  const clientId = body.get("client_id") as string | null;
  const clientSecret = body.get("client_secret") as string | null;
  const refreshToken = body.get("refresh_token") as string | null;

  if (!clientId || !clientSecret || !refreshToken) {
    return oauthError(
      "invalid_request",
      "Missing required parameters: client_id, client_secret, refresh_token"
    );
  }

  const app = await authenticateClient(clientId, clientSecret);
  if (!app) {
    // R-04：认证失败要走**失败专用限流**。放大器的本质是拿半公开的 client_id
    // 反复提交错误 secret，让服务端每次都跑一遍 cost=10 的 bcrypt。
    const limited = await oauthAuthFailureLimit(clientId, clientIp(req.headers));
    if (limited) return limited;
    return oauthError("invalid_client", "Invalid client credentials", 401);
  }

  // Look up the refresh token
  const refreshTokenHash = hashToken(refreshToken);
  const [tokenRecord] = await db
    .select({
      id: oauthToken.id,
      userId: oauthToken.userId,
      scopes: oauthToken.scopes,
      refreshTokenExpiresAt: oauthToken.refreshTokenExpiresAt,
    })
    .from(oauthToken)
    .where(
      and(
        eq(oauthToken.refreshTokenHash, refreshTokenHash),
        eq(oauthToken.appId, app.id),
        isNull(oauthToken.revokedAt)
      )
    )
    .limit(1);

  if (!tokenRecord) {
    return oauthError("invalid_grant", "Invalid refresh token");
  }

  // 续期时同样按应用当前 scope 收口
  if (!validateRequestedScopes(app.scopes, tokenRecord.scopes)) {
    return oauthError("invalid_grant", "Authorization scope is no longer allowed");
  }

  if (tokenRecord.refreshTokenExpiresAt && new Date() > tokenRecord.refreshTokenExpiresAt) {
    return oauthError("invalid_grant", "Refresh token expired");
  }

  // 原子占用旧刷新令牌：并发重放只能有一个请求拿到轮换权
  const claimed = await claimRefreshToken(tokenRecord.id);
  if (!claimed) {
    // 刷新令牌重放：按 OAuth 2.1 / BCP 撤销整条令牌家族。
    // 只回错误不撤令牌的话，攻击者已拿到的新令牌（30 天）会一直有效，
    // 合法用户只会看到偶发登录异常。
    await db
      .update(oauthToken)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(oauthToken.appId, app.id),
          eq(oauthToken.userId, tokenRecord.userId),
          isNull(oauthToken.revokedAt)
        )
      );
    console.warn("[oauth] 刷新令牌重放，已撤销该应用下的令牌家族", {
      appId: app.id,
      userId: tokenRecord.userId,
    });
    return oauthError("invalid_grant", "Refresh token already used");
  }

  // Issue new token pair
  const tokenResponse = await createTokenPair(app.id, tokenRecord.userId, tokenRecord.scopes);

  return Response.json(tokenResponse, {
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}
