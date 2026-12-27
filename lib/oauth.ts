import { db } from "@/db";
import { oauthApp, oauthAuthorizationCode, oauthToken, user as userTable } from "@/db/schema";
import {
  OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS,
  OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS,
  OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS,
} from "@/lib/constants";
import { eq, and, isNull, or } from "drizzle-orm";
import { randomBytes, createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { parseBearer } from "@/lib/bearer";
import { isRateLimitUnavailable } from "@/lib/error-identity";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { RequestBodyTooLargeError, readTextWithLimit } from "@/lib/read-json-with-limit";
import { hashToken } from "@/lib/token-hash";
import bcrypt from "bcryptjs";
import cuid from "cuid";

// --- Token generation & hashing ---

export function generateSecureToken(): string {
  return randomBytes(32).toString("hex");
}

export async function hashSecret(secret: string): Promise<string> {
  return bcrypt.hash(secret, 10);
}

export async function verifySecret(secret: string, hash: string): Promise<boolean> {
  return bcrypt.compare(secret, hash);
}

/** SHA-256 hash for fast token lookups (access/refresh tokens) */
export { hashToken };

// --- Scopes ---

/**
 * OAuth 作用域。
 *
 * `ai:use` 是独立的一项，不与 themes:read / themes:write 捆绑：
 * 一个只读应用不该能烧用户额度，能写主题的应用也不一定需要调模型。
 * 「能消耗额度」必须是用户单独授予的权限。
 */
const VALID_SCOPES = ["themes:read", "themes:write", "profile:read", "ai:use"] as const;
export type OAuthScope = (typeof VALID_SCOPES)[number];

/**
 * OAuth 作用域 → theme-access 语义的「能力」。
 *
 * theme-access 那套令牌用的是 read / ai 两个能力（见 lib/theme-access-token.ts）。
 * OAuth 令牌要能当 AI 身份用，就得能映射到同一套语义，否则两套体系
 * 各判各的，AI 端点会既不接受 PAT 也不接受 OAuth。
 *
 * 映射规则：
 * - themes:read / themes:write → read（能读主题）
 * - ai:use → ai（能消耗额度调模型）
 * - profile:read → 不涉及主题访问，不产生能力
 */
export function oauthScopesToCapabilities(scopes: readonly string[]): string[] {
  const capabilities = new Set<string>();
  for (const scope of scopes) {
    if (scope === "themes:read" || scope === "themes:write") capabilities.add("read");
    if (scope === "ai:use") capabilities.add("ai");
  }
  return [...capabilities];
}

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

export function validateRedirectUri(uri: string, registeredUris: string[]): boolean {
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

// --- OAuth 端点的数据访问 ---
//
// 路由层不再直接拼 SQL：授权码/令牌的读写都收在这里，
// 路由只做协议校验与响应组装。

export async function getActiveOAuthApp(clientId: string) {
  const [app] = await db
    .select({
      id: oauthApp.id,
      name: oauthApp.name,
      description: oauthApp.description,
      scopes: oauthApp.scopes,
      redirectUris: oauthApp.redirectUris,
    })
    .from(oauthApp)
    .where(and(eq(oauthApp.clientId, clientId), eq(oauthApp.isActive, true)))
    .limit(1);
  return app ?? null;
}

export async function getOAuthUserProfile(userId: string) {
  const [profile] = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      emailVerified: userTable.emailVerified,
      image: userTable.image,
    })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return profile ?? null;
}

export async function createAuthorizationCode(input: {
  code: string;
  appId: string;
  userId: string;
  scopes: string[];
  redirectUri: string;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
}): Promise<void> {
  const now = new Date();
  await db.insert(oauthAuthorizationCode).values({
    id: cuid(),
    codeHash: hashToken(input.code),
    appId: input.appId,
    userId: input.userId,
    scopes: input.scopes,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: input.codeChallenge ? input.codeChallengeMethod : null,
    expiresAt: new Date(now.getTime() + OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS * 1000),
    createdAt: now,
  });
}

export async function findAuthorizationCode(appId: string, codeHash: string) {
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
        eq(oauthAuthorizationCode.codeHash, codeHash),
        eq(oauthAuthorizationCode.appId, appId),
        isNull(oauthAuthorizationCode.usedAt)
      )
    )
    .limit(1);
  return authCode ?? null;
}

/** 原子占用授权码：并发下只有一个请求能换到令牌。 */
export async function claimAuthorizationCode(codeId: string): Promise<boolean> {
  const [claimed] = await db
    .update(oauthAuthorizationCode)
    .set({ usedAt: new Date() })
    .where(and(eq(oauthAuthorizationCode.id, codeId), isNull(oauthAuthorizationCode.usedAt)))
    .returning({ id: oauthAuthorizationCode.id });
  return Boolean(claimed);
}

export async function findActiveRefreshToken(appId: string, refreshTokenHash: string) {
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
        eq(oauthToken.appId, appId),
        isNull(oauthToken.revokedAt)
      )
    )
    .limit(1);
  return tokenRecord ?? null;
}

/** 刷新令牌重放：撤销该应用下该用户的整条令牌家族。 */
export async function revokeTokenFamily(appId: string, userId: string): Promise<void> {
  await db
    .update(oauthToken)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(oauthToken.appId, appId), eq(oauthToken.userId, userId), isNull(oauthToken.revokedAt))
    );
}

/** RFC 7009：只吊销本客户端签发的那一条（access 或 refresh）。 */
export async function revokeTokenForApp(appId: string, tokenHash: string): Promise<void> {
  const [record] = await db
    .select({ id: oauthToken.id })
    .from(oauthToken)
    .where(
      and(
        eq(oauthToken.appId, appId),
        or(eq(oauthToken.accessTokenHash, tokenHash), eq(oauthToken.refreshTokenHash, tokenHash))
      )
    )
    .limit(1);
  if (!record) return;

  await db
    .update(oauthToken)
    .set({ revokedAt: new Date(), updatedAt: new Date() })
    .where(eq(oauthToken.id, record.id));
}

export async function createTokenPair(appId: string, userId: string, scopes: string[]) {
  const accessToken = generateSecureToken();
  const refreshToken = generateSecureToken();
  const now = new Date();

  const accessTokenExpiresAt = new Date(now.getTime() + OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS * 1000);
  const refreshTokenExpiresAt = new Date(now.getTime() + OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS * 1000);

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
  const token = parseBearer(authHeader);
  if (!token) return null;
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
  const tokenData = await resolveUserFromBearerToken(req.headers.get("authorization"));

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

export async function authenticateClient(clientId: string, clientSecret: string) {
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

type AuthenticatedClient = NonNullable<Awaited<ReturnType<typeof authenticateClient>>>;

/**
 * 机密客户端认证 + 失败专用限流（R-04）。
 *
 * 放大器是拿半公开的 client_id 反复提交错误 secret，让服务端每次都跑一遍
 * cost=10 的 bcrypt；所以认证失败必须先过 oauthAuthFailureLimit 再回 401。
 * 三个 OAuth 端点共用这一份，避免某个端点漏掉失败限流。
 */
export async function authenticateOAuthClient(
  req: Request,
  clientId: string,
  clientSecret: string
): Promise<
  { app: AuthenticatedClient; response: null } | { app: null; response: Response }
> {
  const app = await authenticateClient(clientId, clientSecret);
  if (app) return { app, response: null };

  const limited = await oauthAuthFailureLimit(clientId, clientIp(req.headers));
  if (limited) return { app: null, response: limited };
  return {
    app: null,
    response: oauthError("invalid_client", "Invalid client credentials", 401),
  };
}

// --- Endpoint request parsing ---

/**
 * 读取 OAuth 端点的限长表单体。
 *
 * 未认证端点不能直接 `formData()`：chunked 请求没有 content-length，
 * 超大 body 会先整块进内存。这里统一按字节上限读文本再解析，并映射为
 * RFC 6749 的 invalid_request 错误响应。
 */
export async function readOAuthFormBody(
  req: Request,
  maxBytes: number
): Promise<{ form: FormData; response: null } | { form: null; response: Response }> {
  try {
    const text = await readTextWithLimit(req, maxBytes);
    const contentType = req.headers.get("content-type") ?? "";
    const form = await new Response(text, {
      headers: contentType ? { "content-type": contentType } : undefined,
    }).formData();
    return { form, response: null };
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return {
        form: null,
        response: oauthError("invalid_request", "request body too large", 413),
      };
    }
    return {
      form: null,
      response: oauthError("invalid_request", "Request body must be form-encoded"),
    };
  }
}

// --- JSON error responses ---

/** RFC 6749 §5.1：令牌响应不得被缓存。 */
export const OAUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

/**
 * 限流后端（Upstash KV）故障且 failClosed 时的统一响应。
 *
 * 不能把 RateLimitUnavailableError 直接抛给路由层：OAuth 路由没有走
 * lib/error-response 的 handleError，未被接住会变成裸 500。这里按 RFC 6749
 * 的 temporarily_unavailable 返回 503 + Retry-After，与无维度时的失败关闭同口径。
 */
function oauthRateLimitUnavailable() {
  const response = oauthError("temporarily_unavailable", "限流服务暂不可用，请稍后重试", 503);
  response.headers.set("Retry-After", "5");
  return response;
}

export function oauthError(error: string, description: string, status: number = 400) {
  // RFC 6749 §5.1：令牌响应不得被缓存
  return Response.json(
    { error, error_description: description },
    {
      status,
      headers: OAUTH_NO_STORE_HEADERS,
    }
  );
}

/**
 * OAuth 端点限流。
 *
 * token 端点每次都会做一次 bcrypt 校验，authorize 每次查库；没有限流时，
 * client_id 半公开（出现在授权链接里）就足以被拿来做 CPU/DB 放大。
 *
 * R-05：闸门不再只靠 IP。IP 可能取不到可信值（直连部署、伪造代理头），
 * 所以这里加一道 **client_id 维度**：换 IP 刷同一个 client_id 一样会被挡。
 * 两个维度都取不到时**失败关闭**（503），而不是退回共享桶——共享桶可被
 * 任意匿名者打满，等于提供一个跨用户的 OAuth DoS 开关。
 */
export async function oauthRateLimit(
  req: Request,
  bucket: string,
  limit: number,
  options: { clientId?: string } = {}
): Promise<Response | null> {
  const dimensions: { key: string; limit: number }[] = [];
  const ip = clientIp(req.headers);
  if (ip) dimensions.push({ key: `${bucket}:ip:${ip}`, limit });
  if (options.clientId) dimensions.push({ key: `${bucket}:client:${options.clientId}`, limit });

  // 一个可信维度都没有时**失败关闭**，而不是退回共享桶：
  // 共享桶意味着任意匿名者都能用几十个请求让全站 OAuth 换票/吊销 429，
  // 这是可被稳定触发的跨用户 DoS。宁可让未正确配置代理的部署直接 503。
  if (dimensions.length === 0) {
    return Response.json(
      {
        error: "temporarily_unavailable",
        error_description:
          "无法确定请求来源：请配置 TRUSTED_PROXY_HOPS 或携带 client_id 后重试",
      },
      { status: 503, headers: { "Retry-After": "60" } }
    );
  }

  for (const dimension of dimensions) {
    let result: Awaited<ReturnType<typeof rateLimit>>;
    try {
      result = await rateLimit(
        dimension.key,
        { limit: dimension.limit, windowSeconds: 60 },
        { failClosed: true }
      );
    } catch (error) {
      if (isRateLimitUnavailable(error)) return oauthRateLimitUnavailable();
      throw error;
    }
    if (!result.success) {
      return Response.json(
        { error: "rate_limited", error_description: "Too many requests" },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))),
          },
        }
      );
    }
  }
  return null;
}

/**
 * OAuth **认证失败** 专用限流。
 *
 * 与 oauthRateLimit 的区别：那个对所有请求计数，成功的兑换也占额度；
 * 这个只在**认证失败**时计数。放大器的本质是「拿一个半公开的 client_id
 * 反复提交错误 secret，让服务端每次都跑一遍 cost=10 的 bcrypt」，
 * 所以失败才是要拦的东西——成功兑换不该被自己的防护措施卡住。
 *
 * 双维度：client_id 挡住「一个 client_id 换 IP 刷」，IP 挡住「换 client_id 刷」。
 * 取不到可信 IP 时只留 client_id 维度。
 */
export async function oauthAuthFailureLimit(
  clientId: string,
  ip: string | null,
  options: { max?: number; windowSeconds?: number } = {}
): Promise<Response | null> {
  const max = options.max ?? 10;
  const windowSeconds = options.windowSeconds ?? 300;

  const keys = [`oauth-auth-fail:client:${clientId}`];
  if (ip) keys.push(`oauth-auth-fail:ip:${ip}`);

  for (const key of keys) {
    let result: Awaited<ReturnType<typeof rateLimit>>;
    try {
      result = await rateLimit(key, { limit: max, windowSeconds }, { failClosed: true });
    } catch (error) {
      if (isRateLimitUnavailable(error)) return oauthRateLimitUnavailable();
      throw error;
    }
    if (!result.success) {
      return Response.json(
        {
          error: "rate_limited",
          error_description: "Too many failed authentication attempts",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))),
          },
        }
      );
    }
  }
  return null;
}
