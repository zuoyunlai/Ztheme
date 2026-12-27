import { auth } from "@/lib/auth";
import { enforceAuthRateLimit } from "@/lib/auth-rate-limit";
import { toNextJsHandler } from "better-auth/next-js";

const handlers = toNextJsHandler(auth.handler);

export async function GET(request: Request) {
  return handlers.GET(request);
}

/**
 * better-auth 的写端点（登录/注册/改密/重置密码等）先过应用级限流。
 *
 * 未配置 TRUSTED_PROXY_CIDRS 时 better-auth 的内置限流会整体跳过（见
 * lib/auth-rate-limit.ts 的说明）；这里按邮箱/会话标识分桶兜底，不依赖代理头。
 * 限流器会读原始请求体并重建 Request 再交给 handler。
 */
export async function POST(request: Request) {
  const guarded = await enforceAuthRateLimit(request);
  if (guarded.response) return guarded.response;
  return handlers.POST(guarded.request);
}
