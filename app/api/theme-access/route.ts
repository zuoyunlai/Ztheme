import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import {
  DEFAULT_TTL_SECONDS,
  createThemeAccessToken,
} from "@/lib/theme-access-token";
import {
  createDbToken,
  listDbTokens,
  MAX_DB_TOKENS_PER_USER,
} from "@/lib/theme-access-db-token";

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

  // 每次 GET 都会签发令牌；按用户限流，避免把签发接口当成写入放大器
  const limited = await rateLimit(`theme-access:${session.user.id}`, {
    limit: 10,
    windowSeconds: 60,
  });
  if (!limited.success) {
    return NextResponse.json(
      { error: "请求过于频繁，请稍后再试" },
      {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))
          ),
        },
      }
    );
  }

  const kind = new URL(request.url).searchParams.get("kind");
  if (kind === "long") {
    // 入库令牌：可逐个吊销，明文只在这里出现一次。
    // 先卡住有效令牌数量，否则每次 GET 都新增一行，表会被无限写入。
    const existing = await listDbTokens(session.user.id);
    if (existing.filter((t) => !t.revokedAt).length >= MAX_DB_TOKENS_PER_USER) {
      return NextResponse.json(
        { error: `最多保留 ${MAX_DB_TOKENS_PER_USER} 个有效长期令牌，请先吊销不用的` },
        { status: 409 }
      );
    }

    const dbToken = await createDbToken(session.user.id, "面板生成");
    return NextResponse.json(
      {
        token: dbToken,
        expiresAt: null,
        header: `Authorization: Bearer ${dbToken}`,
        note: "长期令牌只放请求头；服务端只存指纹，丢失即重新生成，撤销见「令牌列表」。",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // R-02：短时链接令牌显式声明 scope=read——它只是「给你自己的 AI 看一眼
  // 我的私有主题」，不该具备消耗额度、调模型、写库的能力。
  const { token, expiresAt } = createThemeAccessToken(session.user.id, {
    ttlSeconds: DEFAULT_TTL_SECONDS,
    scope: "read",
  });
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");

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
