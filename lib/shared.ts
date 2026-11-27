import { UnauthorizedError } from "@/types/errors";
import { auth } from "@/lib/auth";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { User } from "better-auth";

export async function getCurrentUserId(req?: NextRequest): Promise<string> {
  const session = await auth.api.getSession({
    headers: req?.headers ?? (await headers()),
  });

  if (!session?.user?.id) {
    throw new UnauthorizedError();
  }

  return session.user.id;
}

export async function getCurrentUser(req?: NextRequest): Promise<User> {
  const session = await auth.api.getSession({
    headers: req?.headers ?? (await headers()),
  });

  if (!session) {
    throw new UnauthorizedError();
  }

  return session.user;
}

export function logError(error: Error, context?: Record<string, unknown>) {
  console.error("操作错误：", error, context);

  if (error.name === "UnauthorizedError" || error.name === "ValidationError") {
    console.warn("预期内的错误：", { error: error.message, context });
    return;
  }

  console.error("意外错误：", {
    error: error.message,
    stack: error.stack,
    context,
  });
  // 服务端统一出口：非预期错误同步上报 Sentry。
  // 未配置 DSN 时 SDK 内部 enabled=false，这里等价于空操作。
  Sentry.captureException(error, { extra: context });
}
