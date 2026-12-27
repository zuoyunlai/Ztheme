import { jsonError } from "@/lib/error-response";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * 路由层限流的统一入口。
 *
 * 公开端点 / 上游代理端点 / 用户写端点各自手写一遍 rateLimit 容易漏配或
 * 响应头口径漂移（有的带 Retry-After、有的不带）。这里收敛成两种维度：
 * - enforceIpRateLimit：公开端点，按可信 IP 分桶；取不到可信 IP 时退到全局桶
 *   （调用方用 globalLimit 控制全局上限，避免误伤正常用户）；
 * - enforceUserRateLimit：登录用户写/查端点，按 userId 分桶。
 *
 * 新增端点时优先经过这里，并记得补 handler 级测试。
 */

export type RateLimitedResponseBuilder = (retryAfterSeconds: number) => Response;

/** 默认 429 响应：统一错误契约 + Retry-After。 */
export function defaultRateLimitedResponse(retryAfterSeconds: number): Response {
  const response = jsonError("RATE_LIMITED", "请求过于频繁，请稍后再试", undefined, 429);
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return response;
}

function retryAfterSeconds(reset: number): number {
  return Math.max(1, Math.ceil((reset - Date.now()) / 1000));
}

export type IpRateLimitOptions = {
  bucket: string;
  /** 可信 IP 维度的上限（clientIp() 非空时生效）。 */
  limit: number;
  /** 取不到可信 IP 时的全局兜底上限；默认与 limit 相同。 */
  globalLimit?: number;
  windowSeconds?: number;
  onLimited?: RateLimitedResponseBuilder;
};

export async function enforceIpRateLimit(
  request: Request,
  options: IpRateLimitOptions
): Promise<Response | null> {
  const ip = clientIp(request.headers);
  const key = ip ? `${options.bucket}:ip:${ip}` : `${options.bucket}:global`;
  const limit = ip ? options.limit : (options.globalLimit ?? options.limit);

  const result = await rateLimit(key, {
    limit,
    windowSeconds: options.windowSeconds ?? 60,
  });
  if (result.success) return null;
  return (options.onLimited ?? defaultRateLimitedResponse)(retryAfterSeconds(result.reset));
}

export type UserRateLimitOptions = {
  bucket: string;
  limit: number;
  windowSeconds?: number;
  /** KV 故障时是否失败关闭（抛 RateLimitUnavailableError，由路由映射为 503）。 */
  failClosed?: boolean;
  onLimited?: RateLimitedResponseBuilder;
};

export async function enforceUserRateLimit(
  userId: string,
  options: UserRateLimitOptions
): Promise<Response | null> {
  const result = await rateLimit(
    `${options.bucket}:user:${userId}`,
    { limit: options.limit, windowSeconds: options.windowSeconds ?? 60 },
    { failClosed: options.failClosed }
  );
  if (result.success) return null;
  return (options.onLimited ?? defaultRateLimitedResponse)(retryAfterSeconds(result.reset));
}
