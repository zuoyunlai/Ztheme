import {
  OAUTH_NO_STORE_HEADERS,
  authenticateOAuthClient,
  claimAuthorizationCode,
  claimRefreshToken,
  createTokenPair,
  findActiveRefreshToken,
  findAuthorizationCode,
  hashToken,
  oauthError,
  oauthRateLimit,
  readOAuthFormBody,
  revokeTokenFamily,
  validateRequestedScopes,
  verifyCodeChallenge,
} from "@/lib/oauth";
import { createLogger } from "@/lib/logger";
import { NextRequest } from "next/server";

const logger = createLogger("oauth");

const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  const { form: body, response: bodyError } = await readOAuthFormBody(req, MAX_BODY_BYTES);
  if (!body) return bodyError;

  // 限流放在 body 解析后：client_id 在 body 里，直连部署（无可信 IP）时
  // 也能按客户端分桶。两者都取不到时 oauthRateLimit 会 503 失败关闭，
  // 而不是退回可被匿名者打满的共享桶（见 lib/oauth.ts）。
  const clientIdForLimit = body.get("client_id");
  const limited = await oauthRateLimit(req, "oauth-token", 120, {
    clientId: typeof clientIdForLimit === "string" && clientIdForLimit ? clientIdForLimit : undefined,
  });
  if (limited) return limited;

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

  // Authenticate the client（含 R-04 失败专用限流）
  const auth = await authenticateOAuthClient(req, clientId, clientSecret);
  if (!auth.app) return auth.response;
  const app = auth.app;

  // Look up the authorization code
  const authCode = await findAuthorizationCode(app.id, hashToken(code));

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
  const claimed = await claimAuthorizationCode(authCode.id);

  if (!claimed) {
    return oauthError("invalid_grant", "Authorization code already used");
  }

  // Create tokens
  const tokenResponse = await createTokenPair(app.id, authCode.userId, authCode.scopes);

  return Response.json(tokenResponse, { headers: OAUTH_NO_STORE_HEADERS });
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

  const auth = await authenticateOAuthClient(req, clientId, clientSecret);
  if (!auth.app) return auth.response;
  const app = auth.app;

  // Look up the refresh token
  const refreshTokenHash = hashToken(refreshToken);
  const tokenRecord = await findActiveRefreshToken(app.id, refreshTokenHash);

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
    await revokeTokenFamily(app.id, tokenRecord.userId);
    logger.warn("刷新令牌重放，已撤销该应用下的令牌家族", {
      appId: app.id,
      userId: tokenRecord.userId,
    });
    return oauthError("invalid_grant", "Refresh token already used");
  }

  // Issue new token pair
  const tokenResponse = await createTokenPair(app.id, tokenRecord.userId, tokenRecord.scopes);

  return Response.json(tokenResponse, { headers: OAUTH_NO_STORE_HEADERS });
}
