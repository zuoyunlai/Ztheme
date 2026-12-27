import { createHash } from "node:crypto";

import { jsonError } from "@/lib/error-response";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readTextWithLimit } from "@/lib/read-json-with-limit";

/**
 * better-auth 认证端点的应用级限流。
 *
 * 为什么需要它：`lib/auth.ts` 在未配置 `TRUSTED_PROXY_CIDRS` 时会设置
 * `advanced.ipAddress.disableIpTracking = true`，以防客户端伪造 X-Real-IP
 * 绕过限流；但当前 better-auth（1.7.x）在 `disableIpTracking` 且取不到 IP 时
 * 会让 `resolveRateLimitConfig` 返回 null，内置限流**整体跳过**（不是退化为
 * 共享桶）。默认部署因此对 sign-in / change-password / reset-password 没有任何
 * 限流。
 *
 * 这里按「请求体里的身份标识（邮箱等）哈希」分桶，不依赖代理头：
 * - 直连部署（TRUSTED_PROXY_HOPS=0）下同样生效，且不会出现全站共享桶互相误伤；
 * - 仅在部署方声明了可信反代、`clientIp()` 能取到可信 IP 时，才额外叠加 IP 维度；
 * - 桶键只含 SHA-256 摘要，不把邮箱/会话明文写进限流存储。
 */

const MAX_BODY_BYTES = 16 * 1024;
const AUTH_BASE_PATH = "/api/auth";

export type AuthIdentifierKind = "email" | "session" | "token";

export type AuthRateLimitRule = {
  id: string;
  matches: (path: string) => boolean;
  limit: number;
  windowSeconds: number;
  identifier: AuthIdentifierKind;
  /** 可信 IP 维度的上限（仅当 clientIp() 非空时生效）。 */
  ipLimit?: number;
};

/** 与 better-auth 内置 special rules 对齐的敏感端点（路径相对 /api/auth）。 */
export const AUTH_RATE_LIMIT_RULES: readonly AuthRateLimitRule[] = [
  {
    id: "sign-in",
    matches: (path) => path.startsWith("/sign-in"),
    limit: 10,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 30,
  },
  {
    id: "sign-up",
    matches: (path) => path.startsWith("/sign-up"),
    limit: 5,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 20,
  },
  {
    id: "change-password",
    matches: (path) => path === "/change-password",
    limit: 5,
    windowSeconds: 300,
    identifier: "session",
    ipLimit: 20,
  },
  {
    id: "change-email",
    matches: (path) => path === "/change-email",
    limit: 5,
    windowSeconds: 300,
    identifier: "email",
    ipLimit: 20,
  },
  {
    id: "email-send",
    matches: (path) =>
      path === "/request-password-reset" ||
      path === "/send-verification-email" ||
      path.startsWith("/forget-password") ||
      path.startsWith("/email-otp/"),
    limit: 3,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 10,
  },
  {
    id: "reset-password",
    matches: (path) => path.startsWith("/reset-password"),
    limit: 5,
    windowSeconds: 60,
    identifier: "token",
    ipLimit: 10,
  },
];

/** 把完整 pathname 映射成相对 /api/auth 的子路径；不属于认证面返回 null。 */
export function authSubPath(pathname: string): string | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === AUTH_BASE_PATH) return "/";
  if (!normalized.startsWith(AUTH_BASE_PATH + "/")) return null;
  return normalized.slice(AUTH_BASE_PATH.length);
}

export function resolveAuthRateLimitRule(
  pathname: string
): { rule: AuthRateLimitRule; path: string } | null {
  const path = authSubPath(pathname);
  if (!path) return null;
  const rule = AUTH_RATE_LIMIT_RULES.find((candidate) => candidate.matches(path));
  return rule ? { rule, path } : null;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await readTextWithLimit(request.clone(), MAX_BODY_BYTES);
    if (!text) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function stringField(body: Record<string, unknown> | null, keys: readonly string[]): string | null {
  if (!body) return null;
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function cookieDigest(request: Request): string | null {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  return "session:" + digest("cookie:" + cookie);
}

/**
 * 解析分桶标识。拿不到时回落到 "anon"；"anon" 不建桶（见 enforceAuthRateLimit），
 * 避免 /sign-in/social 这类无邮箱端点落进全站共享桶互相误伤。
 */
export function resolveAuthIdentifier(
  kind: AuthIdentifierKind,
  request: Request,
  body: Record<string, unknown> | null
): string {
  if (kind === "email") {
    const email = stringField(body, ["email", "newEmail", "phoneNumber", "username"]);
    if (email) return "email:" + digest(email.toLowerCase());
    return cookieDigest(request) ?? "anon";
  }

  if (kind === "token") {
    const token = stringField(body, ["token"]);
    if (token) return "token:" + digest(token);
    return cookieDigest(request) ?? "anon";
  }

  return cookieDigest(request) ?? "anon";
}

function rateLimitedResponse(reset: number): Response {
  const response = jsonError("RATE_LIMITED", "尝试过于频繁，请稍后再试", undefined, 429);
  response.headers.set("Retry-After", String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))));
  return response;
}

/**
 * 在交给 better-auth handler 之前执行限流；命中返回 429，未命中返回 null。
 *
 * 只拦 POST（所有敏感写端点都是 POST）。不传 failClosed：KV 故障时 rateLimit
 * 会退化为进程内固定窗口，避免 KV 一挂所有人登录都 503。
 */
export async function enforceAuthRateLimit(request: Request): Promise<Response | null> {
  if (request.method !== "POST") return null;

  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return null;
  }

  const resolved = resolveAuthRateLimitRule(pathname);
  if (!resolved) return null;

  const { rule } = resolved;
  const body = rule.identifier === "session" ? null : await readJsonObject(request);
  const identifier = resolveAuthIdentifier(rule.identifier, request, body);

  const checks: { key: string; limit: number }[] = [];

  // 取不到任何身份标识（例如 /sign-in/social 这种没有邮箱的端点）时不建共享桶：
  // 否则匿名桶被刷满会误伤所有正常请求。这类请求只吃可信 IP 维度（若已配置）。
  if (identifier !== "anon") {
    checks.push({ key: `auth:${rule.id}:${identifier}`, limit: rule.limit });
  }

  const ip = clientIp(request.headers);
  if (ip && rule.ipLimit) {
    checks.push({ key: `auth:${rule.id}:ip:${ip}`, limit: rule.ipLimit });
  }

  for (const check of checks) {
    const result = await rateLimit(check.key, {
      limit: check.limit,
      windowSeconds: rule.windowSeconds,
    });
    if (!result.success) return rateLimitedResponse(result.reset);
  }

  return null;
}
