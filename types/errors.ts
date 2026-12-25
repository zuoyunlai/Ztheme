import z from "zod";

// Error codes for server actions - these survive serialization
export const ErrorCode = {
  UNAUTHORIZED: "UNAUTHORIZED",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  THEME_NOT_FOUND: "THEME_NOT_FOUND",
  THEME_LIMIT_REACHED: "THEME_LIMIT_REACHED",
  ALREADY_PUBLISHED: "ALREADY_PUBLISHED",
  UNKNOWN_ERROR: "UNKNOWN_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// Typed result for server actions
export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: { code: ErrorCode; message: string } };

// Helper to create error results
export function actionError(code: ErrorCode, message: string): ActionResult<never> {
  return { success: false, error: { code, message } };
}

// Helper to create success results
export function actionSuccess<T>(data: T): ActionResult<T> {
  return { success: true, data };
}

export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ValidationError extends Error {
  constructor(
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

export class SubscriptionRequiredError extends Error {
  constructor(
    message = "Subscription required",
    public data?: unknown
  ) {
    super(message);
    this.name = "SubscriptionRequiredError";
  }
}

/**
 * 积分包核销相关的「暂时不能继续」错误。
 *
 * POINTS_UNAVAILABLE：支付未配置、上游拒绝或服务故障，本次没有扣分；
 * POINTS_PENDING：核销结果未知或处理中，保留原请求号待确认，不得换号重扣。
 * 两者都是 503，与「积分不足，去买」（402 SUBSCRIPTION_REQUIRED）区分开。
 */
export class PointsChargeError extends Error {
  constructor(
    message = "积分服务暂时不可用",
    public code: "POINTS_UNAVAILABLE" | "POINTS_PENDING" = "POINTS_UNAVAILABLE",
    public data?: unknown
  ) {
    super(message);
    this.name = "PointsChargeError";
  }
}

/** 限流命中；路由据此返回 429 与 Retry-After。 */
export class RateLimitError extends Error {
  constructor(public reset: number) {
    super("请求过于频繁");
    this.name = "RateLimitError";
  }
}

/**
 * 限流后端不可用（配置了 KV 但调用失败），且调用方要求 fail-closed。
 *
 * 与 RateLimitError 的区别：429 表示「你太频繁了」，503 表示
 * 「我们暂时没法判断」——客户端应该稍后重试，而不是立刻换 IP 再试。
 */
export class RateLimitUnavailableError extends Error {
  constructor(message = "限流服务暂时不可用，请稍后重试") {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

export class ThemeNotFoundError extends Error {
  constructor(message = "Theme not found") {
    super(message);
    this.name = "ThemeNotFoundError";
  }
}

export type ApiErrorCode =
  | "SUBSCRIPTION_REQUIRED"
  | "POINTS_UNAVAILABLE"
  | "POINTS_PENDING"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "UNKNOWN_ERROR";

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public data?: unknown,
    public status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const MyErrorResponseSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  data: z.unknown().optional(),
  status: z.number().optional(),
});

export type MyErrorResponseType = z.infer<typeof MyErrorResponseSchema>;
