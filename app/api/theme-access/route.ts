import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { absoluteUrl } from "@/lib/site";
import { DEFAULT_TTL_SECONDS, createThemeAccessToken } from "@/lib/theme-access-token";
import { createDbToken, listDbTokens, MAX_DB_TOKENS_PER_USER } from "@/lib/theme-access-db-token";
import { DEFAULT_DB_TOKEN_SCOPE } from "@/lib/theme-access-token";

/**
 * 给「AI 接入」面板签发一条短时私有链接。
 *
 * 只有登录用户能拿到；令牌 1 小时过期，只覆盖本人的主题。
 *
 * P3：必须是 POST + 同源。签发是写操作（短时令牌/入库行），
 * 用 GET 时第三方页面一次顶层导航就能触发（SameSite=Lax 会带上会话），
 * 反复触发可塞满长期令牌配额，也把「生成凭据」暴露成可被链接触发的动作。
 */
function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const allowed = new Set<string>([new URL(request.url).origin, new URL(absoluteUrl("/")).origin]);
  return allowed.has(origin);
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "跨站请求不允许" }, { status: 403 });
  }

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
          "Retry-After": String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))),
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

    // 最小权限：面板可显式申请只读令牌（scope=read），默认才带 ai 能力
    const scope = new URL(request.url).searchParams.get("scope") === "read"
      ? "read"
      : DEFAULT_DB_TOKEN_SCOPE;
    const dbToken = await createDbToken(session.user.id, "面板生成", scope);
    return NextResponse.json(
      {
        token: dbToken.token,
        expiresAt: dbToken.expiresAt,
        scope,
        header: `Authorization: Bearer ${dbToken.token}`,
        note: "长期令牌只放请求头，默认 90 天到期；服务端只存指纹，丢失即重新生成，撤销见「令牌列表」。",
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
  // 与 lib/site 同一套解析（NEXT_PUBLIC_SITE_URL → BASE_URL → 本机），
  // 不再只认 NEXT_PUBLIC_SITE_URL，避免反向代理后拼出内部地址
  const indexUrl = absoluteUrl(`/r/private/index.json?t=${encodeURIComponent(token)}`);

  return NextResponse.json(
    {
      token,
      expiresAt,
      indexUrl,
      note: "该链接 1 小时后失效，只列出你本人未发布到社区的主题；不要公开分享。",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
