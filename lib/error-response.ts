import {
  MyErrorResponseType,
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

export type LegacyErrorInit = {
  status?: number;
  message?: string;
  data?: unknown;
  headers?: Record<string, string>;
  /** 历史响应里的额外顶层字段（slug / details / hint / allowed 等），原样保留。 */
  extras?: Record<string, unknown>;
};

/**
 * 过渡期兼容错误响应：历史契约是裸 `{ error: "snake_case_code" }`。
 *
 * 这些端点（v1、OAuth 应用、/r/* 公开注册表、支付回调）已经发布给 agent /
 * CLI / 第三方应用，直接把 body 换成 `{code,message,data,status}` 会让按
 * `.error` 分支的调用方全部失效。因此这里做**过渡期双写**：
 *
 *   body = error（旧值）+ code（同旧值）+ message + data + status，
 *   历史附加字段原样带到顶层。
 *
 * 旧调用方继续读 `error`（值不变），新调用方可以按统一契约读 `code`。
 * 等外部调用方完成迁移后，再删除 `error` 字段并同步下调
 * `scripts/check-error-contract.mjs` 的白名单。
 *
 * OAuth 标准错误（RFC 6749 的 error / error_description）不走这里。
 */
export function legacyJsonError(error: string, init: LegacyErrorInit = {}): Response {
  const status = init.status ?? 400;
  const body = {
    error,
    code: error,
    message: init.message ?? error,
    data: init.data,
    status,
    ...(init.extras ?? {}),
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

export function handleError(error: unknown, context: Record<string, unknown> = {}): Response {
  if (error instanceof ValidationError) {
    return jsonError("VALIDATION_ERROR", error.message, { details: error.details }, 400);
  }

  if (error instanceof SubscriptionRequiredError) {
    return jsonError("SUBSCRIPTION_REQUIRED", error.message, error.data, 402);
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
  // 500 也保持 JSON 错误契约：agent/CLI 客户端不应需要为「未预期异常」
  // 单独解析纯文本。注意不要把内部异常信息带出去。
  return jsonError("UNKNOWN_ERROR", "服务器内部错误", undefined, 500);
}
