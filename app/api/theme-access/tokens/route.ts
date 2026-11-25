import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { listDbTokens, revokeDbToken } from "@/lib/theme-access-db-token";

/** 列出当前用户的长期令牌（只有元数据，绝不含明文）。 */
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  const items = await listDbTokens(session.user.id);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}

/** 撤销一条令牌：只能撤销自己的，已撤销的返回 404。 */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }

  const revoked = await revokeDbToken(session.user.id, id);
  if (!revoked) {
    return NextResponse.json({ error: "令牌不存在或已撤销" }, { status: 404 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
