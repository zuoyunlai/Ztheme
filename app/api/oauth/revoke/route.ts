import {
  authenticateClient,
  hashToken,
  oauthAuthFailureLimit,
  oauthError,
  oauthRateLimit,
  revokeTokenForApp,
} from "@/lib/oauth";
import { clientIp } from "@/lib/rate-limit";
import { RequestBodyTooLargeError, readTextWithLimit } from "@/lib/read-json-with-limit";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 16 * 1024;

export async function POST(req: NextRequest) {
  // 未认证端点不能直接 formData()：chunked 请求没有 content-length，
  // 超大 body 会先整块进内存。与 token 端点同一上限。
  let body: FormData | null = null;
  try {
    const text = await readTextWithLimit(req, MAX_BODY_BYTES);
    const contentType = req.headers.get("content-type") ?? "";
    body = await new Response(text, {
      headers: contentType ? { "content-type": contentType } : undefined,
    }).formData();
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return oauthError("invalid_request", "request body too large", 413);
    }
    body = null;
  }
  if (!body) {
    return oauthError("invalid_request", "Request body must be form-encoded");
  }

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

  const app = await authenticateClient(clientId, clientSecret);
  if (!app) {
    // 与 token 端点同口径：错误 secret 会触发 bcrypt，必须走失败专用限流。
    const failureLimited = await oauthAuthFailureLimit(clientId, clientIp(req.headers));
    if (failureLimited) return failureLimited;
    return oauthError("invalid_client", "Invalid client credentials", 401);
  }

  const tokenHash = hashToken(token);

  // 仅吊销本客户端签发的那一条；找不到也按 RFC 7009 返回 200
  await revokeTokenForApp(app.id, tokenHash);

  return new Response(null, { status: 200 });
}
