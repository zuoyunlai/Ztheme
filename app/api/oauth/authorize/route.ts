import { db } from "@/db";
import { oauthApp, oauthAuthorizationCode } from "@/db/schema";
import { OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS } from "@/lib/constants";
import {
  generateSecureToken,
  hashToken,
  oauthError,
  oauthRateLimit,
  parseScopes,
  validateRedirectUri,
  validateRequestedScopes,
  validateScopes,
} from "@/lib/oauth";
import { auth } from "@/lib/auth";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import cuid from "cuid";
import { NextRequest } from "next/server";

type AuthorizeParams = {
  clientId: string;
  redirectUri: string;
  responseType: string;
  scopeParam: string;
  state: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string;
};

function toAuthorizeParams(source: URLSearchParams | FormData): AuthorizeParams {
  const stringValue = (key: string): string => {
    const value = source.get(key);
    return typeof value === "string" ? value : "";
  };
  const nullable = (key: string): string | null => {
    const value = stringValue(key);
    return value ? value : null;
  };

  return {
    clientId: stringValue("client_id"),
    redirectUri: stringValue("redirect_uri"),
    responseType: stringValue("response_type"),
    scopeParam: stringValue("scope"),
    state: nullable("state"),
    codeChallenge: nullable("code_challenge"),
    codeChallengeMethod: stringValue("code_challenge_method") || "S256",
  };
}

type AuthorizeApp = {
  id: string;
  redirectUris: string[];
  scopes: string[];
};

/**
 * 参数、客户端与 scope 的公共校验。
 *
 * 关键点：请求 scope 必须 ⊆ 应用注册时批准的 scope。只对照全局 VALID_SCOPES
 * 会让只读客户端在链接里写 themes:write 就自升权限。
 */
async function validateAuthorizeRequest(
  params: AuthorizeParams
): Promise<{ app: AuthorizeApp; scopes: string[] } | Response> {
  if (!params.clientId || !params.redirectUri || !params.responseType || !params.scopeParam) {
    return oauthError(
      "invalid_request",
      "Missing required parameters: client_id, redirect_uri, response_type, scope"
    );
  }

  if (params.responseType !== "code") {
    return oauthError("unsupported_response_type", "Only response_type=code is supported");
  }

  const [app] = await db
    .select({
      id: oauthApp.id,
      redirectUris: oauthApp.redirectUris,
      scopes: oauthApp.scopes,
    })
    .from(oauthApp)
    .where(and(eq(oauthApp.clientId, params.clientId), eq(oauthApp.isActive, true)))
    .limit(1);

  if (!app) {
    return oauthError("invalid_client", "Unknown client_id");
  }

  if (!validateRedirectUri(params.redirectUri, app.redirectUris)) {
    return oauthError("invalid_request", "redirect_uri not registered");
  }

  const scopes = parseScopes(params.scopeParam);
  if (!validateScopes(scopes)) {
    return oauthError("invalid_scope", "Invalid or unsupported scope");
  }
  if (!validateRequestedScopes(app.scopes, scopes)) {
    return oauthError("invalid_scope", "Requested scope is not allowed for this client", 403);
  }

  // 只支持 S256；plain 等于把 verifier 明文放进授权请求，起不到拦截作用
  if (params.codeChallenge && params.codeChallengeMethod !== "S256") {
    return oauthError("invalid_request", "Only code_challenge_method=S256 is supported");
  }

  return { app, scopes };
}

function isTrustedOrigin(origin: string, req: NextRequest): boolean {
  const allowed = new Set<string>([req.nextUrl.origin]);
  for (const value of [process.env.BETTER_AUTH_URL, process.env.BASE_URL]) {
    if (!value) continue;
    try {
      allowed.add(new URL(value).origin);
    } catch {
      // 配置值不合法时忽略
    }
  }
  return allowed.has(origin);
}

/**
 * GET 只负责校验参数并把用户送到同意页，**不签发授权码**。
 *
 * 以前这里一拿到会话就建码并 302 回客户端，等于任何已注册应用都能
 * 在用户毫无交互的情况下拿到授权（顶层 GET 会携带 SameSite=Lax 的会话 Cookie）。
 */
export async function GET(req: NextRequest) {
  const limited = await oauthRateLimit(req, "oauth-authorize-get", 120, {
    clientId: req.nextUrl.searchParams.get("client_id") ?? undefined,
  });
  if (limited) return limited;

  const params = toAuthorizeParams(req.nextUrl.searchParams);
  const result = await validateAuthorizeRequest(params);
  if (result instanceof Response) return result;

  const pageUrl = new URL("/oauth/authorize", req.nextUrl.origin);
  req.nextUrl.searchParams.forEach((value, key) => {
    pageUrl.searchParams.set(key, value);
  });
  return Response.redirect(pageUrl.toString(), 302);
}

/**
 * POST 是真正的同意动作：必须有会话、必须是同源表单提交。
 * decision=deny 时按 OAuth 规范带 error=access_denied 回到客户端。
 */
export async function POST(req: NextRequest) {
  const limited = await oauthRateLimit(req, "oauth-authorize-post", 60);
  if (limited) return limited;

  const form = await req.formData().catch(() => null);
  if (!form) {
    return oauthError("invalid_request", "Request body must be form-encoded");
  }

  const params = toAuthorizeParams(form);
  const result = await validateAuthorizeRequest(params);
  if (result instanceof Response) return result;

  // CSRF：同意动作必须由本站页面发起。
  // 缺 Origin 直接拒绝（以前是「有才校验」，等于非浏览器可绕过）；
  // 浏览器会带 Sec-Fetch-Site，存在时必须同源。
  const origin = req.headers.get("origin");
  if (!origin || !isTrustedOrigin(origin, req)) {
    return oauthError("invalid_request", "Cross-origin consent is not allowed", 403);
  }
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "same-site") {
    return oauthError("invalid_request", "Cross-site consent is not allowed", 403);
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    return oauthError("login_required", "请先登录后再授权", 401);
  }

  const decision = form.get("decision");
  if (decision !== "approve") {
    const deniedUrl = new URL(params.redirectUri);
    deniedUrl.searchParams.set("error", "access_denied");
    if (params.state) deniedUrl.searchParams.set("state", params.state);
    return Response.redirect(deniedUrl.toString(), 302);
  }

  const code = generateSecureToken();
  const now = new Date();

  // 只存哈希：授权码与 access/refresh token 走同一条安全基线
  await db.insert(oauthAuthorizationCode).values({
    id: cuid(),
    codeHash: hashToken(code),
    appId: result.app.id,
    userId: session.user.id,
    scopes: result.scopes,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: params.codeChallenge ? params.codeChallengeMethod : null,
    expiresAt: new Date(now.getTime() + OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS * 1000),
    createdAt: now,
  });

  const redirectUrl = new URL(params.redirectUri);
  redirectUrl.searchParams.set("code", code);
  if (params.state) redirectUrl.searchParams.set("state", params.state);

  return Response.redirect(redirectUrl.toString(), 302);
}
