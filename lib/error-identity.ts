import {
  PointsChargeError,
  RateLimitError,
  RateLimitUnavailableError,
  SubscriptionRequiredError,
  ThemeNotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/types/errors";

/**
 * 跨 bundle 的错误判型（唯一入口）。
 *
 * Next 的服务端模块可能被打进多个 bundle（修复记录 a3bc7a35：主题详情页
 * 因 instanceof 漏判把 404 变成 500），所以单靠 instanceof 不够；但散落各处
 * 直接比 `error.name === "XxxError"` 又会在类改名时静默失效。
 *
 * 这里取并集：instanceof 命中即可，否则退回本文件集中维护的字面量。
 * 不用 ctor.name：生产构建可能压缩类名，而构造函数写入的 name 是字面量。
 * 业务代码只调用 isXxxError()，门禁禁止其他位置裸比 name。
 */
function named<T extends Error>(
  error: unknown,
  ctor: abstract new (...args: never[]) => T,
  literal: string
): error is T {
  return error instanceof ctor || (error instanceof Error && error.name === literal);
}

export function isThemeNotFound(error: unknown): error is ThemeNotFoundError {
  return named(error, ThemeNotFoundError, "ThemeNotFoundError");
}

export function isUnauthorized(error: unknown): error is UnauthorizedError {
  return named(error, UnauthorizedError, "UnauthorizedError");
}

export function isValidationError(error: unknown): error is ValidationError {
  return named(error, ValidationError, "ValidationError");
}

export function isSubscriptionRequired(error: unknown): error is SubscriptionRequiredError {
  return named(error, SubscriptionRequiredError, "SubscriptionRequiredError");
}

export function isPointsChargeError(error: unknown): error is PointsChargeError {
  return named(error, PointsChargeError, "PointsChargeError");
}

export function isRateLimit(error: unknown): error is RateLimitError {
  return named(error, RateLimitError, "RateLimitError");
}

export function isRateLimitUnavailable(error: unknown): error is RateLimitUnavailableError {
  return named(error, RateLimitUnavailableError, "RateLimitUnavailableError");
}
