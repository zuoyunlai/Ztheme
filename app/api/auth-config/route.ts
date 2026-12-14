import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * 运行时 OAuth 可用性探测。
 *
 * 登录弹窗可能出现在静态页面里，服务端组件在构建期读不到生产环境变量；
 * 这里按请求返回布尔值（不泄露 clientId/secret），让按钮显隐跟随真实配置。
 */
export async function GET() {
  return NextResponse.json(
    {
      google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    },
    { headers: { "cache-control": "no-store" } }
  );
}
