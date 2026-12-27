import { getActiveOAuthApp, oauthError } from "@/lib/oauth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { NextRequest } from "next/server";

/**
 * 公开的应用元数据端点（同意页展示应用名与申请权限）。
 *
 * 每次请求都会查库：按可信 IP（若已配置）或全局桶做宽松限流，
 * 避免被当成低成本的数据库放大面；正常用户远低于阈值。
 */
export async function GET(req: NextRequest) {
  const ip = clientIp(req.headers);
  const limited = await rateLimit(ip ? `oauth-app-info:${ip}` : "oauth-app-info:global", {
    limit: ip ? 120 : 600,
    windowSeconds: 60,
  });
  if (!limited.success) {
    const response = oauthError("rate_limited", "Too many requests", 429);
    response.headers.set(
      "Retry-After",
      String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000)))
    );
    return response;
  }

  const clientId = req.nextUrl.searchParams.get("client_id");

  if (!clientId) {
    return oauthError("invalid_request", "Missing client_id");
  }

  const app = await getActiveOAuthApp(clientId);

  if (!app) {
    return oauthError("invalid_client", "Unknown client_id");
  }

  return Response.json({ name: app.name, description: app.description, scopes: app.scopes });
}
