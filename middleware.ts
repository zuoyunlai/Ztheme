import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { API_AUTH_PREFIX, DEFAULT_LOGIN_REDIRECT } from "./routes";

/**
 * 只做「有没有会话 cookie」的廉价判断，不碰数据库。
 *
 * 这样 Edge middleware 对 pglite / 真实 Postgres 都能用：真库走 TCP（pg），
 * 在 Edge 里根本连不上，早先在这里调 auth.api.getSession 会直接 500。
 * 真正的会话校验留给各页面与接口自己（它们跑在 Node 运行时）。
 */
export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith(API_AUTH_PREFIX)) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    return NextResponse.redirect(new URL(DEFAULT_LOGIN_REDIRECT, request.url));
  }

  if (pathname === "/dashboard" || pathname === "/settings") {
    return NextResponse.redirect(new URL("/settings/themes", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/editor/theme/:themeId", "/dashboard", "/settings/:path*", "/success"],
};
