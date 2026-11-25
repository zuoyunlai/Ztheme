import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { createThemeAccessToken } from "@/lib/theme-access-token";

/**
 * 给「AI 接入」面板签发一条短时私有链接。
 *
 * 只有登录用户能拿到；令牌 1 小时过期，只覆盖本人的主题。
 */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session?.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  const { token, expiresAt } = createThemeAccessToken(session.user.id);
  const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/$/, "");

  return NextResponse.json(
    {
      token,
      expiresAt,
      indexUrl: `${origin}/r/private/index.json?t=${token}`,
      note: "该链接 1 小时后失效，只列出你本人未发布到社区的主题；不要公开分享。",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
