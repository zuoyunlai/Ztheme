import { db } from "@/db";
import { oauthApp, oauthToken } from "@/db/schema";
import {
  OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS,
  OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS,
} from "@/lib/constants";
import { eq, and, isNull } from "drizzle-orm";
import { randomBytes, createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import bcrypt from "bcryptjs";
import cuid from "cuid";

// --- Token generation & hashing ---

export function generateSecureToken(): string {
  return randomBytes(32).toString("hex");
}

export async function hashSecret(secret: string): Promise<string> {
  return bcrypt.hash(secret, 10);
}

export async function verifySecret(
  secret: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(secret, hash);
}

/** SHA-256 hash for fast token lookups (access/refresh tokens) */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// --- Scopes ---

const VALID_SCOPES = ["themes:read", "themes:write", "profile:read"] as const;
export type OAuthScope = (typeof VALID_SCOPES)[number];

export function validateScopes(scopes: string[]): scopes is OAuthScope[] {
  return scopes.every((s) => VALID_SCOPES.includes(s as OAuthScope));
}

/**
 * 请求的 scope 必须是应用注册时批准范围的子集。
 *
 * 只对照全局 VALID_SCOPES 远远不够：那样一个只被批准 themes:read 的客户端
 * 只要在授权链接里写 themes:write 就能自升权限。
 */
export function validateRequestedScopes(
  appScopes: readonly string[],
  requested: readonly string[]
): boolean {
  return requested.every((scope) => appScopes.includes(scope));
}

export function parseScopes(scopeString: string): string[] {
  return scopeString
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// --- Redirect URI validation ---

export function validateRedirectUri(
  uri: string,
  registeredUris: string[]
): boolean {
  return registeredUris.includes(uri);
}

// --- PKCE ---

export function verifyCodeChallenge(
  codeVerifier: string,
  codeChallenge: string,
  method: string
): boolean {
  // 只接受 S256；plain 等于把 verifier 明文放在授权请求里，起不到拦截作用
  if (method !== "S256") return false;
  const hash = createHash("sha256").update(codeVerifier).digest("base64url");
  const given = Buffer.from(hash, "utf8");
  const expected = Buffer.from(codeChallenge, "utf8");
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

// --- Token creation ---

/**
 * 原子占用刷新令牌：只有「仍未撤销」时更新才会成功。
 *
 * 先查再撤销在多连接并发下会两个请求都通过校验，各自签发一套新令牌，
 * 轮换随之失效。这里把判定放进 UPDATE 的 WHERE，由数据库保证只有一个赢家。
 */
export async function claimRefreshToken(tokenId: string): Promise<boolean> {
  const [claimed] = await db
    .update(oauthToken)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(oauthToken.id, tokenId), isNull(oauthToken.revokedAt)))
    .returning({ id: oauthToken.id });

  return Boolean(claimed);
}

export async function createTokenPair(
  appId: string,
  userId: string,
  scopes: string[]
) {
  const accessToken = generateSecureToken();
  const refreshToken = generateSecureToken();
  const now = new Date();

  const accessTokenExpiresAt = new Date(
    now.getTime() + OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS * 1000
  );
  const refreshTokenExpiresAt = new Date(
    now.getTime() + OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS * 1000
  );

  await db.insert(oauthToken).values({
    id: cuid(),
    accessTokenHash: hashToken(accessToken),
    refreshTokenHash: hashToken(refreshToken),
    appId,
    userId,
    scopes,
    accessTokenExpiresAt,
    refreshTokenExpiresAt,
    createdAt: now,
    updatedAt: now,
  });

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: "Bearer" as const,
    expires_in: OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS,
    scope: scopes.join(" "),
  };
}

// --- Bearer token resolution ---

export async function resolveUserFromBearerToken(
  authHeader: string | null
): Promise<{ userId: string; scopes: string[] } | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  const tokenHash = hashToken(token);

  const [record] = await db
    .select({
      userId: oauthToken.userId,
      scopes: oauthToken.scopes,
      accessTokenExpiresAt: oauthToken.accessTokenExpiresAt,
    })
    .from(oauthToken)
    .innerJoin(oauthApp, eq(oauthToken.appId, oauthApp.id))
    .where(
      and(
        eq(oauthToken.accessTokenHash, tokenHash),
        isNull(oauthToken.revokedAt),
        // 应用停用后，已签发的访问令牌也应立即失效，而不是拖到过期
        eq(oauthApp.isActive, true)
      )
    )
    .limit(1);

  if (!record) return null;
  if (new Date() > record.accessTokenExpiresAt) return null;

  return { userId: record.userId, scopes: record.scopes };
}

export function requireScope(scopes: string[], required: OAuthScope): boolean {
  return scopes.includes(required);
}

export async function requireAuth(
  req: NextRequest,
  scope: OAuthScope
): Promise<
  | { tokenData: { userId: string; scopes: string[] }; error: null }
  | { tokenData: null; error: Response }
> {
  const tokenData = await resolveUserFromBearerToken(
    req.headers.get("authorization")
  );

  if (!tokenData) {
    return {
      tokenData: null,
      error: oauthError("invalid_token", "访问令牌无效或已过期", 401),
    };
  }

  if (!requireScope(tokenData.scopes, scope)) {
    return {
      tokenData: null,
      error: oauthError("insufficient_scope", `Requires ${scope} scope`, 403),
    };
  }

  return { tokenData, error: null };
}

// --- Client authentication ---

export async function authenticateClient(
  clientId: string,
  clientSecret: string
) {
  const [app] = await db
    .select({
      id: oauthApp.id,
      clientSecretHash: oauthApp.clientSecretHash,
      scopes: oauthApp.scopes,
    })
    .from(oauthApp)
    .where(and(eq(oauthApp.clientId, clientId), eq(oauthApp.isActive, true)))
    .limit(1);

  if (!app) return null;

  const valid = await verifySecret(clientSecret, app.clientSecretHash);
  if (!valid) return null;

  return app;
}

// --- JSON error responses ---

export function oauthError(
  error: string,
  description: string,
  status: number = 400
) {
  return Response.json({ error, error_description: description }, { status });
}

/**
 * OAuth 端点限流。
 *
 * token 端点每次都会做一次 bcrypt 校验，authorize 每次查库；没有限流时，
 * client_id 半公开（出现在授权链接里）就足以被拿来做 CPU/DB 放大。
 */
export async function oauthRateLimit(
  req: Request,
  bucket: string,
  limit: number
): Promise<Response | null> {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
  const result = await rateLimit(`${bucket}:${ip}`, {
    limit,
    windowSeconds: 60,
  });
  if (result.success) return null;

  return Response.json(
    { error: "rate_limited", error_description: "Too many requests" },
    {
      status: 429,
      headers: {
        "Retry-After": String(
          Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))
        ),
      },
    }
  );
}
