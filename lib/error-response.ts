import {
  MyErrorResponseType,
  PointsChargeError,
  RateLimitError,
  RateLimitUnavailableError,
  SubscriptionRequiredError,
  ThemeNotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/types/errors";
import { logError } from "./shared";

export function jsonError(
  code: MyErrorResponseType["code"],
  message: MyErrorResponseType["message"],
  data: MyErrorResponseType["data"],
  status: MyErrorResponseType["status"]
): Response {
  const response: MyErrorResponseType = { code, message, data, status };
  return new Response(JSON.stringify(response), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function handleError(error: unknown, context: Record<string, unknown> = {}): Response {
  if (error instanceof ValidationError) {
    return jsonError("VALIDATION_ERROR", error.message, { details: error.details }, 400);
  }

  if (error instanceof SubscriptionRequiredError) {
    return jsonError("SUBSCRIPTION_REQUIRED", error.message, error.data, 402);
  }

  if (error instanceof PointsChargeError) {
    return jsonError(error.code, error.message, error.data, 503);
  }

  if (error instanceof ThemeNotFoundError) {
    return jsonError("THEME_NOT_FOUND", error.message, undefined, 404);
  }

  if (error instanceof UnauthorizedError) {
    return jsonError("UNAUTHORIZED", error.message, undefined, 401);
  }

  if (error instanceof RateLimitError) {
    const response = jsonError("RATE_LIMITED", error.message, undefined, 429);
    response.headers.set(
      "Retry-After",
      String(Math.max(1, Math.ceil((error.reset - Date.now()) / 1000)))
    );
    return response;
  }

  // 限流后端不可用：503 + Retry-After。客户端应稍后重试，
  // 而不是立刻换 IP 再试（换了也会撞同一道闸）。
  if (error instanceof RateLimitUnavailableError) {
    const response = jsonError("RATE_LIMITED", error.message, undefined, 503);
    response.headers.set("Retry-After", "5");
    return response;
  }

  logError(error as Error, context);
  return new Response("服务器内部错误", { status: 500 });
}
