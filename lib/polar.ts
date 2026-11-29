import { Polar } from "@polar-sh/sdk";

export const polar = new Polar({
  accessToken: process.env.POLAR_ACCESS_TOKEN!,
  server: process.env.NODE_ENV === "production" ? "production" : "sandbox",
});

/** 没有访问令牌就无法调用客户 API（结账、删号取消订阅）。 */
export function isPolarConfigured(): boolean {
  return Boolean(process.env.POLAR_ACCESS_TOKEN);
}

/**
 * Polar SDK 的错误带 statusCode；404 / ResourceNotFound 表示「客户不存在」，
 * 对免费用户是正常情况，可以忽略。其余错误（网络、5xx、鉴权）不能吞掉。
 */
export function isPolarNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, statusCode } = error as { name?: unknown; statusCode?: unknown };
  return name === "ResourceNotFound" || statusCode === 404;
}
