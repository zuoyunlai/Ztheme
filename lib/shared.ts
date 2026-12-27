import { UnauthorizedError, ValidationError } from "@/types/errors";
import { auth } from "@/lib/auth";
import { createLogger } from "@/lib/logger";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { User } from "better-auth";

const logger = createLogger("error");

/**
 * 读取当前会话的唯一入口：路由、页面与 action 都从这里取，不要各自
 * `auth.api.getSession({ headers: … })`——否则 headers 的取法一处分叉，
 * 登录态就会按入口不同而不同。
 */
export async function getCurrentSession(req?: Request) {
  return auth.api.getSession({
    headers: req?.headers ?? (await headers()),
  });
}

export async function getCurrentUserId(req?: Request): Promise<string> {
  const session = await getCurrentSession(req);

  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }

  return session.user.id;
}

export async function getCurrentUser(req?: Request): Promise<User> {
  const session = await getCurrentSession(req);

  if (!session) {
    throw new UnauthorizedError();
  }

  return session.user;
}

export function logError(error: Error, context?: Record<string, unknown>) {
  // instanceof 而不是比 name：错误名可被任意构造（错误的类也能命名成
  // UnauthorizedError），据此跳过 Sentry 等于给误报留后门。
  if (error instanceof UnauthorizedError || error instanceof ValidationError) {
    logger.warn("预期内的错误", { error: error.message, ...context });
    return;
  }

  logger.error("意外错误", { error: error.message, stack: error.stack, ...context });
  // 服务端统一出口：非预期错误同步上报 Sentry。
  // 未配置 DSN 时 SDK 内部 enabled=false，这里等价于空操作。
  Sentry.captureException(error, { extra: context });
}
