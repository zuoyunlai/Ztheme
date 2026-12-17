import {
  authenticateOAuthClient,
  hashToken,
  oauthError,
  oauthRateLimit,
  readOAuthFormBody,
  revokeTokenForApp,
} from "@/lib/oauth";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  const { form: body, response: bodyError } = await readOAuthFormBody(req, MAX_BODY_BYTES);
  if (!body) return bodyError;

  // 与 token 端点一致：先解析再限流，client_id 作为无可信 IP 时的兜底维度。
  const clientIdForLimit = body.get("client_id");
  const limited = await oauthRateLimit(req, "oauth-revoke", 60, {
    clientId: typeof clientIdForLimit === "string" && clientIdForLimit ? clientIdForLimit : undefined,
  });
  if (limited) return limited;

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

  // 与 token 端点同口径：认证失败走失败专用限流
  const auth = await authenticateOAuthClient(req, clientId, clientSecret);
  if (!auth.app) return auth.response;
  const app = auth.app;

  const tokenHash = hashToken(token);

  // 仅吊销本客户端签发的那一条；找不到也按 RFC 7009 返回 200
  await revokeTokenForApp(app.id, tokenHash);

  return new Response(null, { status: 200 });
}
