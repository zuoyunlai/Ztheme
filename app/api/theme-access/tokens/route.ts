import { NextResponse } from "next/server";

import { jsonError } from "@/lib/error-response";
import { NO_STORE_HEADERS } from "@/lib/http-cache";
import { rateLimit } from "@/lib/rate-limit";
import { getCurrentSession } from "@/lib/shared";
import { isSameOriginRequest } from "@/lib/site";
import { listDbTokens, revokeDbToken } from "@/lib/theme-access-db-token";

/** 列出当前用户的长期令牌（只有元数据，绝不含明文）。 */
export async function GET() {
  const session = await getCurrentSession();
  if (!session?.user) {
    return jsonError("UNAUTHORIZED", "请先登录", undefined, 401);
  }

  const items = await listDbTokens(session.user.id);
  return NextResponse.json({ items }, { headers: NO_STORE_HEADERS });
}

/**
 * 撤销一条令牌：只能撤销自己的，已撤销的返回 404。
 *
 * 写操作与 POST /api/theme-access 同口径：必须同源（缺 Origin / 外站一律拒绝），
 * 并按用户限流，避免撤销接口成为写入放大器。
 */
export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonError("FORBIDDEN", "跨站请求不允许", undefined, 403);
  }

  const session = await getCurrentSession();
  if (!session?.user) {
    return jsonError("UNAUTHORIZED", "请先登录", undefined, 401);
  }

  const limited = await rateLimit(`theme-access-tokens:delete:${session.user.id}`, {
    limit: 30,
    windowSeconds: 60,
  });
  if (!limited.success) {
    const response = jsonError("RATE_LIMITED", "请求过于频繁，请稍后再试", undefined, 429);
    response.headers.set(
      "Retry-After",
      String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000)))
    );
    return response;
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return jsonError("VALIDATION_ERROR", "缺少 id", undefined, 400);
  }

  const revoked = await revokeDbToken(session.user.id, id);
  if (!revoked) {
    return jsonError("THEME_NOT_FOUND", "令牌不存在或已撤销", undefined, 404);
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
