import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { API_AUTH_PREFIX, DEFAULT_LOGIN_REDIRECT } from "./routes";

/**
 * Next 16 把 middleware 约定改名为 proxy（默认 Node.js 运行时，不再支持 Edge）。
 * 这里只做「有没有会话 cookie」的廉价判断，不碰数据库：
 * 早先在这里调 auth.api.getSession 会连库，proxy 一旦跑在 Edge 会直接 500。
 * 真正的会话校验留给各页面与接口自己。
 */
export async function proxy(request: NextRequest) {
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
