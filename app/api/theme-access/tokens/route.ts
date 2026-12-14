import { NextResponse } from "next/server";

import { getCurrentSession } from "@/lib/shared";
import { listDbTokens, revokeDbToken } from "@/lib/theme-access-db-token";
import { legacyJsonError } from "@/lib/error-response";

/** 列出当前用户的长期令牌（只有元数据，绝不含明文）。 */
export async function GET() {
  const session = await getCurrentSession();
  if (!session?.user) {
    return legacyJsonError("请先登录", { status: 401 });
  }

  const items = await listDbTokens(session.user.id);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}

/** 撤销一条令牌：只能撤销自己的，已撤销的返回 404。 */
export async function DELETE(request: Request) {
  const session = await getCurrentSession();
  if (!session?.user) {
    return legacyJsonError("请先登录", { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return legacyJsonError("缺少 id", { status: 400 });
  }

  const revoked = await revokeDbToken(session.user.id, id);
  if (!revoked) {
    return legacyJsonError("令牌不存在或已撤销", { status: 404 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
